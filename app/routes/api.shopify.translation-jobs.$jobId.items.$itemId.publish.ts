import { inspectPublicationTarget, publicationSnapshot } from "../lib/publication-preflight.server";
import { readBackShopifyTranslation } from "../lib/shopify-publication-verification.server";
import type {
  ActionFunctionArgs,
} from "react-router";
import { revisionTargetMatches } from "../lib/manual-revision-publication.server";
import { verifySourceIdentity } from "../lib/shopify-source-identity";

import {
  authenticate,
} from "../shopify.server";

export async function action({
  request,
  params,
}: ActionFunctionArgs) {
  const {
    admin,
  } =
    await authenticate.admin(
      request,
    );

  const {
    jobId,
    itemId,
  } =
    params;

  if (
    !jobId ||
    !itemId
  ) {
    return Response.json(
      {
        message:
          "Missing translation job or item ID.",
      },
      {
        status:
          400,
      },
    );
  }

  const authorization =
    request.headers.get(
      "authorization",
    );

  if (
    !authorization
  ) {
    return Response.json(
      {
        message:
          "Missing Shopify ID token.",
      },
      {
        status:
          401,
      },
    );
  }

  if (request.method !== "POST") return Response.json({message:"Method not allowed."},{status:405});
  const input = await request.json().catch(() => null);
  const preflightOnly = input?.intent === "preflight";
  const verifyOnly = input?.intent === "reconcile";
  if (!preflightOnly && (!["publish","reconcile"].includes(input?.intent) || input.confirm !== true ||
      (!verifyOnly && !/^[a-f0-9]{64}$/.test(input.snapshot ?? "")))) {
    return Response.json({message:"Explicit confirmation and publication preflight required."},{status:400});
  }

  const backendUrl =
    process.env
      .ACA_LOCALE_BACKEND_URL ??
    "http://127.0.0.1:3001";

  try {
    /*
     * 1. Read the approved item from NestJS.
     */
    const jobResponse =
      await fetch(
        `${backendUrl}/api/v1/translations/jobs/${encodeURIComponent(
          jobId,
        )}`,
        {
          headers: {
            Authorization:
              authorization,
          },
        },
      );

    const jobText =
      await jobResponse.text();

    if (
      !jobResponse.ok
    ) {
      return new Response(
        jobText,
        {
          status:
            jobResponse.status,

          headers: {
            "Content-Type":
              "application/json",
          },
        },
      );
    }

    const job =
      JSON.parse(
        jobText,
      );

    const item =
      job.items?.find(
        (
          candidate:
            any,
        ) =>
          candidate.id ===
          itemId,
      );

    if (
      !item
    ) {
      return Response.json(
        {
          message:
            "Translation job item not found.",
        },
        {
          status:
            404,
        },
      );
    }

    /*
     * Idempotency.
     */
    if (
      item.status ===
        "PUBLISHED"
    ) {
      return Response.json({
        published:
          true,

        alreadyPublished:
          true,

        item,
      });
    }

    if (
      item.status !==
        "APPROVED"
    ) {
      return Response.json(
        {
          message:
            `Translation item cannot be published from status "${item.status}".`,
        },
        {
          status:
            400,
        },
      );
    }

    if (
      !item.approvedValue
    ) {
      return Response.json(
        {
          message:
            "Translation item has no approved value.",
        },
        {
          status:
            400,
        },
      );
    }

    if ((preflightOnly || verifyOnly) && (input.expectedValue !== item.approvedValue || input.expectedSourceValue !== item.sourceValue)) {
      return Response.json({message:"Approval changed. Refresh the publication view.",code:"APPROVAL_CHANGED"},{status:409});
    }

    const resourceId =
      item.field?.resource
        ?.shopifyResourceId;

    const fieldKey =
      item.field?.key;

    if (
      !resourceId ||
      !fieldKey
    ) {
      return Response.json(
        {
          message:
            "Translation item is missing Shopify resource information.",
        },
        {
          status:
            400,
        },
      );
    }

    /*
     * Verify publication eligibility in NestJS
     * before making any Shopify write.
     */
    const preparationResponse = await fetch(
      `${backendUrl}/api/v1/translations/jobs/${encodeURIComponent(
        jobId,
      )}/items/${encodeURIComponent(
        itemId,
      )}/publication/prepare?manualStudio=true`,
      {
        method: "POST",
        headers: {
          Authorization: authorization,
        },
      },
    );

    if (!preparationResponse.ok) {
      return new Response(
        await preparationResponse.text(),
        {
          status: preparationResponse.status,
          headers: {
            "Content-Type": "application/json",
          },
        },
      );
    }

    const prepared = await preparationResponse.json();
    if (prepared.alreadyPublished || prepared.value !== item.approvedValue || prepared.sourceDigest !== item.sourceDigest) {
      return Response.json({message:"Approval changed. Refresh the review before publishing."}, {status:409});
    }

    /*
     * 2. Read the CURRENT source digest
     * directly from Shopify.
     *
     * We never publish using a stale snapshot.
     */
    const resourceResponse =
      await admin.graphql(
        `#graphql
          query AcaLocalePublishResource(
            $resourceId: ID!
            $targetLocale: String!
          ) {
            translatableResource(resourceId: $resourceId) {
              resourceId
              translatableContent {
                key
                value
                locale
                digest
              }
              translations(locale: $targetLocale) {
                key
                locale
                value
                outdated
                market { id }
              }
            }
          }
        `,
        {
          variables: {
            resourceId,
            targetLocale: job.targetLocale,
          },
        },
      );

    const resourceJson =
      (await resourceResponse.json()) as unknown as {
        errors?: unknown;
        data?: { translatableResource?: any };
      };

    if (
      resourceJson.errors
    ) {
      console.error(
        "[ACA Locale] Shopify translatableResource failed:",
        resourceJson.errors,
      );

      return Response.json(
        {
          message:
            "Unable to read current Shopify translation source.",

          errors:
            resourceJson.errors,
        },
        {
          status:
            502,
        },
      );
    }

    const identity = verifySourceIdentity(
      { resourceId, sourceLocale: job.sourceLocale, fieldKey },
      resourceJson.data?.translatableResource,
    );
    if (!identity.ok) {
      return Response.json(
        { message: "Shopify source identity verification failed. Rescan the resource before publishing.", code: identity.code },
        { status: 409 },
      );
    }
    if (resourceJson.data?.translatableResource?.translatableContent?.filter((f:any)=>f.key===fieldKey).length !== 1) {
      return Response.json({code:"SOURCE_IDENTITY_AMBIGUOUS",message:"Shopify source field is ambiguous."},{status:409});
    }
    const content = identity.content;

    /*
     * Critical optimistic concurrency check.
     *
     * If the merchant changed the source
     * after ACA Locale generated the translation,
     * publishing must stop.
     */
    if (
      content.digest !==
      item.sourceDigest || content.value !== item.sourceValue
    ) {
      return Response.json(
        {
          message:
            "The Shopify source content changed after this translation was generated. Rescan and regenerate before publishing.",

          code:
            content.value===item.sourceValue ? "SOURCE_DIGEST_REFRESH_REQUIRED" : "SOURCE_DIGEST_MISMATCH",

          storedDigest:
            item.sourceDigest,

          currentDigest:
            content.digest,

          sourceValue:
            item.sourceValue,

          currentSourceValue:
            content.value,
        },
        {
          status:
            409,
        },
      );
    }

    /*
     * 3. Publish to Shopify.
     */
    const target = inspectPublicationTarget(resourceJson.data?.translatableResource?.translations,
      fieldKey, job.targetLocale, item.approvedValue);
    if (!target.ok) return Response.json({message:"Shopify target is ambiguous or incomplete.",code:"TARGET_UNAVAILABLE"},{status:409});
    const alreadyExistsOnShopify = target.alreadyCurrent;
    if (!prepared.revisionTarget && target.conflicts) {
      return Response.json({message:"A different current translation exists on Shopify. No overwrite performed.",code:"EXISTING_TRANSLATION"},{status:409});
    }

    if (prepared.revisionTarget && !revisionTargetMatches(
      prepared.revisionTarget.expectedTargetDigest,
      resourceJson.data?.translatableResource?.translations,
      fieldKey, job.targetLocale, item.approvedValue,
    )) {
      return Response.json({message:"La traduzione su Shopify è cambiata dopo la riapertura. Nessuna sovrascrittura: verifica il contenuto e la scansione.",code:"REVISION_TARGET_CHANGED"}, {status:409});
    }

    const snapshot = publicationSnapshot(["STANDARD",jobId,itemId,resourceId,fieldKey,
      job.sourceLocale,job.targetLocale,item.sourceDigest,item.approvedValue,prepared.revisionTarget ?? null], target.target);
    if (preflightOnly) return Response.json({ready:true,snapshot,alreadyCurrent:alreadyExistsOnShopify,actualValue:target.target?.value??null,checkedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store"}});
    if (verifyOnly && !alreadyExistsOnShopify) return Response.json({message:"Approved value is not current on Shopify; no write performed.",code:"LIVE_VALUE_NOT_CONFIRMED"},{status:409});
    if (!verifyOnly && snapshot !== input.snapshot) return Response.json({message:"Source, approval or live target changed. Repeat preflight.",code:"PREFLIGHT_CHANGED"},{status:409});

    let publication: any = null;

    {
      // Re-read local eligibility after the live Shopify read. This closes the
      // usual stale approval window when a merchant reopens a proposal.
      const currentApproval = await fetch(
        `${backendUrl}/api/v1/translations/jobs/${encodeURIComponent(jobId)}/items/${encodeURIComponent(itemId)}/publication/prepare?manualStudio=true`,
        { method: "POST", headers: { Authorization: authorization } },
      );
      if (!currentApproval.ok) return new Response(await currentApproval.text(), { status: currentApproval.status, headers: { "Content-Type": "application/json" } });
      const latest = await currentApproval.json();
      if (latest.alreadyPublished || latest.value !== item.approvedValue || latest.sourceDigest !== item.sourceDigest ||
          JSON.stringify(latest.revisionTarget ?? null) !== JSON.stringify(prepared.revisionTarget ?? null)) {
        return Response.json({message:"Approval changed. Refresh the review before publishing."}, {status:409});
      }
    }
    if (!alreadyExistsOnShopify && !verifyOnly) {
      const registerResponse =
      await admin.graphql(
        `#graphql
          mutation AcaLocaleRegisterTranslation(
            $resourceId: ID!
            $translations: [TranslationInput!]!
          ) {
            translationsRegister(
              resourceId: $resourceId
              translations: $translations
            ) {
              translations {
                key
                locale
                value
                outdated
                updatedAt
              }

              userErrors {
                field
                message
              }
            }
          }
        `,
        {
          variables: {
            resourceId,

            translations: [
              {
                locale:
                  job.targetLocale,

                key:
                  fieldKey,

                value:
                  item.approvedValue,

                translatableContentDigest:
                  content.digest,
              },
            ],
          },
        },
      );

    const registerJson =
      (await registerResponse.json()) as unknown as {
        errors?: unknown;
        data?: { translationsRegister?: any };
      };

    if (
      registerJson.errors
    ) {
      console.error(
        "[ACA Locale] translationsRegister GraphQL failed:",
        registerJson.errors,
      );

      return Response.json(
        {
          message:
            "Shopify translation publication failed.",

          errors:
            registerJson.errors,
        },
        {
          status:
            502,
        },
      );
    }

    publication =
      registerJson.data
        ?.translationsRegister;

    if (!publication || !Array.isArray(publication.translations)) {
      return Response.json(
        { message: "Shopify did not confirm the translation mutation result." },
        { status: 502 },
      );
    }

    const userErrors =
      publication
        ?.userErrors ??
      [];

    if (
      userErrors.length >
      0
    ) {
      return Response.json(
        {
          message:
            "Shopify rejected the translation.",

          userErrors,
        },
        {
          status:
            422,
        },
      );
    }
    }

    const verification = await readBackShopifyTranslation(admin, { resourceId, fieldKey,
      locale: job.targetLocale, approvedValue: item.approvedValue });
    if (verification.status !== "VERIFIED") {
      return Response.json({message:"Shopify read-back did not confirm the approval; do not retry the write.",code:"READBACK_FAILED",verification},{status:409});
    }

    /*
     * 4. Only AFTER Shopify succeeds,
     * confirm publication in NestJS.
     */
    const confirmationResponse =
      await fetch(
        `${backendUrl}/api/v1/translations/jobs/${encodeURIComponent(
          jobId,
        )}/items/${encodeURIComponent(
          itemId,
        )}/publication/confirm`,
        {
          method:
            "POST",

          headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({value:item.approvedValue,sourceDigest:item.sourceDigest,publicationActor:alreadyExistsOnShopify?'RECONCILED':'MANUAL'}),
        },
      );

    const confirmationText =
      await confirmationResponse.text();

    if (
      !confirmationResponse.ok
    ) {
      console.error(
        "[ACA Locale] Shopify published successfully but local confirmation failed:",
        confirmationText,
      );

      return Response.json(
        {
          message:
            "Translation was published to Shopify, but ACA Locale could not confirm the local state.",

          code:
            "LOCAL_CONFIRMATION_FAILED",

          shopify:
            publication,

          backend:
            confirmationText,
        },
        {
          status:
            502,
        },
      );
    }

    const localItem =
      JSON.parse(
        confirmationText,
      );

    return Response.json({
      published:
        true,

      alreadyPublished:
        alreadyExistsOnShopify,

      shopify:
        publication,

      item:
        localItem,
      verification,
    });
  } catch (error) {
    console.error(
      "[ACA Locale] Translation publication failed:",
      error,
    );

    return Response.json(
      {
        message:
          "Translation publication failed.",
      },
      {
        status:
          502,
      },
    );
  }
}
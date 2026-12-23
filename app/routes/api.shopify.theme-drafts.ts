import { inspectPublicationTarget, publicationSnapshot } from "../lib/publication-preflight.server";
import {inspectMissingThemeField,signThemeRecovery} from "../lib/theme-source-recovery.server";
import { attestDiscardedReopen } from "../lib/discarded-reopen.server";
import { createHmac } from "node:crypto";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { parseThemeResourceId, themeCategory } from "../lib/theme-resource-identity";
import { excludedReason } from "../lib/theme-studio-domain";
import { revisionTargetMatches } from "../lib/manual-revision-publication.server";
import { readBackShopifyTranslation } from "../lib/shopify-publication-verification.server";

const TEXT_TYPES = new Set(["SINGLE_LINE_TEXT_FIELD", "MULTI_LINE_TEXT_FIELD", "RICH_TEXT_FIELD"]);
const MAX_KEYS = 50;
const backendUrl = () => process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";

/** R4.7B: tenant-authenticated, Shopify-verified, non-executable draft storage. */
export async function action({ request }: ActionFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  if (request.method !== "POST") return Response.json({ message: "Method not allowed." }, { status: 405 });
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return Response.json({ message: "Missing Shopify ID token." }, { status: 401 });

  // R4.7C: manual one-field translation. Always re-fetch Shopify first.
  // Only this Shopify-authenticated gateway can attest verified source text.
  let requested: any;
  try { requested = await request.clone().json(); } catch {
    return Response.json({ message: "Invalid request JSON." }, { status: 400 });
  }
  if (["batch-preview","batch-start","batch-pause","batch-reset-uncertain"].includes(requested?.intent)) {
    const {draftId,plan,confirm,maxEstimatedCharacters,batchId,key,digest}=requested;
    if(typeof draftId!=="string"||!/^c[a-z0-9]{10,40}$/.test(draftId))
      return Response.json({code:"BATCH_CHANGED",message:"Invalid draft identifier."},{status:400});
    try{
      const response=await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}/manual-batch`,{
        method:"POST",headers:{Authorization:authorization,"Content-Type":"application/json"},
        body:JSON.stringify({intent:requested.intent.slice(6),plan,confirm,maxEstimatedCharacters,batchId,key,digest}),signal:AbortSignal.timeout(90000)});
      return new Response(await response.text(),{status:response.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    }catch{return Response.json({code:"BATCH_UNAVAILABLE",message:"Batch state unavailable. Refresh before retrying."},{status:502});}
  }
  if(["recovery-search","recovery-relink","recovery-archive"].includes(requested?.intent)){
    const {draftId,key,revision,search,selectedKey,selectedDigest,confirm}=requested;
    if(typeof draftId!=="string"||!/^c[a-z0-9]{10,40}$/.test(draftId)||typeof key!=="string"||!key||key.length>300||
      !(revision===null||typeof revision==="string")||(search!==undefined&&(typeof search!=="string"||search.length>150))||
      (requested.intent!=="recovery-search"&&confirm!==true)||
      (requested.intent==="recovery-relink"&&(typeof selectedKey!=="string"||!selectedKey||selectedKey.length>300||typeof selectedDigest!=="string"||!selectedDigest||selectedDigest.length>256)))
      return Response.json({code:"RECOVERY_CHANGED",message:"Invalid recovery request."},{status:400});
    try{
      const lookup=await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}`,{headers:{Authorization:authorization},signal:AbortSignal.timeout(15000)});
      if(!lookup.ok)return Response.json({code:"RECOVERY_CHANGED",message:"Draft unavailable."},{status:lookup.status});
      const draft=await lookup.json() as any;
      const field=draft?.selectedFields?.find((f:any)=>f.key===key);
      if(!field||!["APPROVED","PUBLISHED","OBSOLETE"].includes(field.itemStatus)||field.reviewRevision!==undefined&&field.reviewRevision!==revision||
        (field.reviewRevision??null)!==revision||["TRANSLATING","PUBLISHING"].includes(draft.status)||!field.translatedValue?.trim())
        return Response.json({code:"RECOVERY_CHANGED",message:"Recovery proposal changed or busy."},{status:409});
      const found=await inspectMissingThemeField((q,o)=>admin.graphql(q,o),draft,field,search??"",requested.intent==="recovery-relink"?selectedKey:undefined);
      if(requested.intent==="recovery-search")return Response.json(found,{headers:{"Cache-Control":"no-store"}});
      if(found.code!=="FIELD_MISSING")return Response.json({code:found.code,message:"Missing source could not be verified."},{status:409});
      const candidate=requested.intent==="recovery-relink"?found.candidates?.find(c=>c.key===selectedKey&&c.digest===selectedDigest&&c.targetDigest===requested.selectedTargetDigest&&c.targetOutdated===requested.selectedTargetOutdated&&c.eligible):undefined;
      if(requested.intent==="recovery-relink"&&!candidate)return Response.json({code:"RECOVERY_CHANGED",message:"Recovery target changed or is already assigned."},{status:409});
      const signed=signThemeRecovery(session.shop,draft,field,requested.intent==="recovery-relink"?"RELINK":"ARCHIVE_FIELD",candidate);
      const response=await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}/recover-field`,{
        method:"POST",headers:{Authorization:authorization,"Content-Type":"application/json",...signed.headers},body:JSON.stringify({confirm:true,proof:signed.proof}),signal:AbortSignal.timeout(15000)});
      return new Response(await response.text(),{status:response.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    }catch{return Response.json({code:"SOURCE_UNAVAILABLE",message:"Shopify source verification unavailable."},{status:502});}
  }
  if (requested?.intent === "translate-next") {
    const draftId = requested.draftId;
    if (typeof draftId !== "string" || !/^c[a-z0-9]{10,40}$/.test(draftId)) {
      return Response.json({ message: "Invalid draft identifier." }, { status: 400 });
    }
    try {
      const draftResponse = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}`, {
        headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000),
      });
      if (!draftResponse.ok) return Response.json({ message: "Unable to read draft." }, { status: 502 });
      const draft = await draftResponse.json() as any;
      if (!draft || !["DRAFT", "PARTIAL_REVIEW"].includes(draft.status) ||
          !Array.isArray(draft.selectedFields)) {
        return Response.json({ message: "Draft not eligible for translation." }, { status: 409 });
      }
      const next = draft.selectedFields.find((f: any) =>
        !f.manualBatchUncertain && !["NEEDS_REVIEW", "APPROVED", "PUBLISHED", "DISCARDED", "REJECTED","OBSOLETE"].includes(f.itemStatus ?? ""));
      if (!next) return Response.json({ message: "No pending draft fields." }, { status: 409 });
      // Batch calls pin the specific confirmed field; never translate a different
      // field if another session advanced or changed the draft meanwhile.
      if (requested.expectedField !== undefined && (
          requested.expectedField?.key !== next.key || requested.expectedField?.digest !== next.digest)) {
        return Response.json({ code: "BATCH_FIELD_CHANGED", message: "The next theme field changed. Refresh the job before continuing." }, { status: 409 });
      }
      const identity = parseThemeResourceId(draft.resourceGid);
      if (!identity || themeCategory(draft.resourceGid) !== draft.resourceType ||
          identity.themeId !== draft.themeId || draft.sourceLocale !== "it") {
        return Response.json({ message: "Draft theme identity mismatch." }, { status: 409 });
      }
      const response = await admin.graphql(`#graphql
        query AcaThemeDraftTranslate($id: ID!, $locale: String!, $themeId: ID!) {
          theme(id: $themeId) { id role }
          translatableResource(resourceId: $id) {
            resourceId
            translatableContent { key value locale type digest }
            translations(locale: $locale) { key value outdated market { id } }
          }
        }`, { variables: { id: draft.resourceGid, locale: draft.targetLocale, themeId: `gid://shopify/OnlineStoreTheme/${draft.themeId}` } });
      const shopify = await response.json() as any;
      if (shopify.errors?.length || shopify.data?.theme?.id !== `gid://shopify/OnlineStoreTheme/${draft.themeId}` ||
        shopify.data?.translatableResource?.resourceId !== draft.resourceGid) {
        return Response.json({ message: "Theme resource no longer available." }, { status: 409 });
      }
      const resource = shopify.data.translatableResource;
      const field = resource.translatableContent?.find((f: any) => f.key === next.key);
      const matches = resource.translations?.filter((t: any) => t.key === next.key && !t.market) ?? [];
      const translated = matches[0];
      if (!field || excludedReason(field) || matches.length > 1 ||
          resource.translatableContent.filter((f: any) => f.key === next.key).length !== 1 ||
          field.digest !== next.digest || (translated?.value?.trim() && !translated.outdated)) {
        return Response.json({ code: "SOURCE_CHANGED", message: "Shopify source changed or field is no longer eligible. No DeepL call made." }, { status: 409 });
      }
      const fieldPayload = {
        key: field.key as string, digest: field.digest as string,
        sourceValue: field.value as string,
        contentType: /<\/?[a-z][^>]*>/i.test(field.value) ? "HTML" as const : "TEXT" as const,
      };
      const payload = { field: fieldPayload };
      const timestamp = String(Date.now());
      const secret = process.env.SHOPIFY_API_SECRET;
      if (!secret) throw new Error("Shopify gateway secret missing");
      const signature = createHmac("sha256", secret).update(
        `${timestamp}\n${session.shop}\n${JSON.stringify({ draftId, field: fieldPayload })}`,
      ).digest("hex");
      const backendResponse = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}/translate-next`, {
        method: "POST",
        headers: { Authorization: authorization, "Content-Type": "application/json",
          "X-ACA-Theme-Timestamp": timestamp, "X-ACA-Theme-Signature": signature },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(240000),
      });
      return new Response(await backendResponse.text(), {
        status: backendResponse.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    } catch (error) {
      console.error("[ACA Locale] Theme draft translation failed", {
        message: error instanceof Error ? error.message : "Unknown error",
      });
      return Response.json({ code: "THEME_TRANSLATION_UNAVAILABLE", message: "Unable to translate this draft field." }, { status: 502 });
    }
  }
  // R4.8A.6: single-field, human-initiated Shopify publication. No bulk path.
  if (["publish-approved","publication-preflight","verify-published"].includes(requested?.intent)) {
    const preflightOnly = requested.intent === "publication-preflight";
    const publishedVerification = requested.intent === "verify-published";
    const { draftId, key } = requested;
    if (typeof draftId !== "string" || !/^c[a-z0-9]{10,40}$/.test(draftId) ||
        typeof key !== "string" || !key || key.length > 300 ||
        (!preflightOnly && !publishedVerification && (requested.confirm !== true ||
          (requested.verifyOnly !== true && !/^[a-f0-9]{64}$/.test(requested.snapshot ?? ""))))) {
      return Response.json({ code: "INVALID_CONFIRMATION", message: "Explicit single-field confirmation required." }, { status: 400 });
    }
    try {
      const draftResponse = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}`, {
        headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000),
      });
      if (!draftResponse.ok) return Response.json({ message: "Draft lookup failed." }, { status: 502 });
      const draft = await draftResponse.json() as any;
      const item = draft?.selectedFields?.find((f: any) => f.key === key);
      if (publishedVerification) {
        const identity = parseThemeResourceId(draft?.resourceGid ?? "");
        if (!draft || !item || item.itemStatus !== "PUBLISHED" || !identity ||
            identity.themeId !== draft.themeId || themeCategory(draft.resourceGid) !== draft.resourceType ||
            typeof item.translatedValue !== "string" || !item.translatedValue.trim()) {
          return Response.json({message:"Published theme field identity missing."},{status:409});
        }
        const verification = await readBackShopifyTranslation(admin, {resourceId:draft.resourceGid,
          fieldKey:key,locale:draft.targetLocale,approvedValue:item.translatedValue});
        return Response.json({verification},{headers:{"Cache-Control":"no-store"}});
      }
      if (!draft || !item || item.itemStatus !== "APPROVED" || item.validationPassed !== true ||
          typeof item.translatedValue !== "string" || !item.translatedValue.trim() ||
          item.translatedValue.length > 25000 || typeof item.sourceValue !== "string" ||
          typeof item.digest !== "string" || !item.digest) {
        return Response.json({ code: "NOT_APPROVED", message: "Only an explicitly approved, validated field can be published." }, { status: 409 });
      }
      if ((item.reviewRevision ?? null) !== (requested.revision ?? null)) {
        return Response.json({ code: "APPROVAL_CHANGED", message: "Approval changed. Reload and confirm the current version." }, { status: 409 });
      }
      const identity = parseThemeResourceId(draft.resourceGid);
      if (!identity || themeCategory(draft.resourceGid) !== draft.resourceType ||
          identity.themeId !== draft.themeId || draft.sourceLocale !== "it" ||
          draft.targetLocale === "it") {
        return Response.json({ code: "THEME_MISMATCH", message: "Invalid theme publication identity." }, { status: 409 });
      }
      // Reject script, executable URLs and Shopify Liquid from both sides.
      if (/<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(item.translatedValue) ||
          /\{[%{][\s\S]*?[%}]\}/.test(item.translatedValue)) {
        return Response.json({ code: "UNSAFE_TRANSLATION", message: "Translation contains unsafe markup or Liquid." }, { status: 409 });
      }
      const sourceResponse = await admin.graphql(`#graphql
        query AcaThemePublishPreflight($id: ID!, $locale: String!, $themeId: ID!) {
          theme(id: $themeId) { id role }
          translatableResource(resourceId: $id) {
            resourceId
            translatableContent { key value locale type digest }
            translations(locale: $locale) { key value locale outdated market { id } }
          }
        }`, { variables: { id: draft.resourceGid, locale: draft.targetLocale, themeId: `gid://shopify/OnlineStoreTheme/${draft.themeId}` } });
      const sourceJson = await sourceResponse.json() as any;
      const resource = sourceJson.data?.translatableResource;
      if (sourceJson.errors?.length || sourceJson.data?.theme?.id !== `gid://shopify/OnlineStoreTheme/${draft.themeId}` ||
          resource?.resourceId !== draft.resourceGid || !Array.isArray(resource.translatableContent) || !Array.isArray(resource.translations)) {
        return Response.json({ code: "RESOURCE_CHANGED", message: "Theme resource no longer available." }, { status: 409 });
      }
      const source = resource.translatableContent?.find((f: any) => f.key === key);
      if (!source || resource.translatableContent?.filter((f:any)=>f.key===key).length!==1 || source.locale !== "it" || !TEXT_TYPES.has(source.type) ||
          source.digest !== item.digest || source.value !== item.sourceValue) {
        return Response.json({ code: !source ? "FIELD_MISSING" : source && source.locale==="it" && TEXT_TYPES.has(source.type) && source.value===item.sourceValue && source.digest!==item.digest && resource.translatableContent?.filter((f:any)=>f.key===key).length===1 ? "SOURCE_DIGEST_REFRESH_REQUIRED" : "STALE_SOURCE", message: "Shopify source verification requires a targeted review refresh." }, { status: 409 });
      }
      const target = inspectPublicationTarget(resource.translations,key,draft.targetLocale,item.translatedValue);
      if (!target.ok) return Response.json({code:"TARGET_UNAVAILABLE",message:"Shopify target is ambiguous or incomplete."},{status:409});
      const existing = (resource.translations ?? []).filter((t: any) => t.key === key && t.locale === draft.targetLocale && !t.market?.id);
      const revised = item.expectedTargetDigest !== undefined;
      // A revision may replace only the exact global value previously published by ACA.
      if (revised ? (!/^[a-f0-9]{64}$/.test(item.expectedTargetDigest) ||
          !revisionTargetMatches(item.expectedTargetDigest, resource.translations, key, draft.targetLocale, item.translatedValue)) :
          (existing.length > 1 || (existing.length === 1 && !existing[0].outdated &&
          existing[0].value?.trim() && existing[0].value !== item.translatedValue))) {
        return Response.json({ code: "EXISTING_TRANSLATION", message: "A different current global translation exists; nothing was overwritten." }, { status: 409 });
      }
      const alreadyCurrent = target.alreadyCurrent;
      const snapshot = publicationSnapshot(["THEME",draftId,key,draft.themeId,draft.resourceGid,draft.targetLocale,
        item.digest,item.translatedValue,item.reviewRevision??null,item.expectedTargetDigest??null],target.target);
      if (!preflightOnly && requested.verifyOnly !== true && snapshot !== requested.snapshot) {
        return Response.json({code:"PREFLIGHT_CHANGED",message:"Source, approval or live target changed. Repeat preflight."},{status:409});
      }
      if (requested.verifyOnly === true && !alreadyCurrent) {
        return Response.json({ code: "LIVE_VALUE_NOT_CONFIRMED", message: "The approved value is not current on Shopify. No write performed; investigate before retrying." }, { status: 409 });
      }
      // Claim AFTER checking live identity/target and BEFORE the Shopify mutation.
      // The backend checks the current glossary and locks local editorial state.
      const secret = process.env.SHOPIFY_API_SECRET;
      if (!secret) throw new Error("Gateway signing key missing");
      const claim = { key, digest: item.digest, value: item.translatedValue,
        revision: item.reviewRevision ?? null, expectedTargetDigest: item.expectedTargetDigest ?? null, alreadyCurrent };
      const claimTimestamp = String(Date.now());
      const claimSignature = createHmac("sha256", secret).update(
        `${claimTimestamp}\n${session.shop}\n${JSON.stringify({ draftId, claim })}`,
      ).digest("hex");
      const claimResponse = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}/claim-publication${preflightOnly ? "?preflight=true" : ""}`, {
        method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json",
          "X-ACA-Theme-Timestamp": claimTimestamp, "X-ACA-Theme-Signature": claimSignature },
        body: JSON.stringify(claim), signal: AbortSignal.timeout(15000),
      });
      if (!claimResponse.ok) return new Response(await claimResponse.text(), {
        status: claimResponse.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
      const claimed = await claimResponse.json() as { token?: string; reconciliationOnly?: boolean; ready?: boolean };
      if (preflightOnly) {
        if (claimed.ready !== true) return Response.json({message:"Theme preflight unavailable."},{status:409});
        return Response.json({ready:true,snapshot,alreadyCurrent,actualValue:target.target?.value??null,checkedAt:new Date().toISOString()},{headers:{"Cache-Control":"no-store"}});
      }
      if (typeof claimed.token !== "string" || (!alreadyCurrent && claimed.reconciliationOnly !== false)) {
        return Response.json({ code: "CLAIM_FAILED", message: "Invalid publication claim; no write performed." }, { status: 409 });
      }
      if (!alreadyCurrent) {
        const mutation = await admin.graphql(`#graphql
          mutation AcaThemePublish($resourceId: ID!, $translations: [TranslationInput!]!) {
            translationsRegister(resourceId: $resourceId, translations: $translations) {
              userErrors { field message }
              translations { key value }
            }
          }`, { variables: {
            resourceId: draft.resourceGid,
            translations: [{ key, locale: draft.targetLocale, value: item.translatedValue,
              translatableContentDigest: item.digest }],
          } });
        const result = await mutation.json() as any;
        if (result.errors?.length || result.data?.translationsRegister?.userErrors?.length ||
            !result.data?.translationsRegister?.translations?.some((t: any) =>
              t.key === key && t.value === item.translatedValue)) {
          return Response.json({ code: "SHOPIFY_REJECTED", message: "Shopify rejected the translation; review the Admin API error.",
            details: result.data?.translationsRegister?.userErrors ?? result.errors ?? [] }, { status: 409 });
        }
      }
      const verification = await readBackShopifyTranslation(admin, {
        resourceId: draft.resourceGid, fieldKey: key, locale: draft.targetLocale,
        approvedValue: item.translatedValue,
      });
      if (verification.status !== "VERIFIED") {
        return Response.json({ code: "READBACK_FAILED", message: "Shopify write could not be verified; do not retry before checking Shopify.",
          verification }, { status: 409 });
      }
      const receipt = { key, digest: item.digest, value: item.translatedValue,
        resourceGid: draft.resourceGid, locale: draft.targetLocale, token: claimed.token };
      const timestamp = String(Date.now());
      const signature = createHmac("sha256", secret).update(
        `${timestamp}\n${session.shop}\n${JSON.stringify({ draftId, receipt })}`,
      ).digest("hex");
      const record = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(draftId)}/record-publication`, {
        method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json",
          "X-ACA-Theme-Timestamp": timestamp, "X-ACA-Theme-Signature": signature },
        body: JSON.stringify(receipt), signal: AbortSignal.timeout(15000),
      });
      if (!record.ok) return Response.json({ code: "RECEIPT_FAILED",
        message: "Shopify verified the translation, but ACA Locale could not record publication. Reconcile before retry.",
        status: record.status }, { status: 409 });
      return Response.json({ status: "PUBLISHED", verified: true, alreadyCurrent,
        key, locale: draft.targetLocale, verifiedAt: verification.verifiedAt, verification });
    } catch (error) {
      console.error("[ACA Locale] Theme publishing failed", {
        message: error instanceof Error ? error.message : "Unknown error",
      });
      return Response.json({ code: "PUBLISH_UNAVAILABLE", message: "Theme publication could not be completed. Verify Shopify before retrying." }, { status: 502 });
    }
  }
  if (requested?.intent === "ai-review") {
    if ((requested.confirm !== true && requested.automatic !== true) || typeof requested.draftId !== "string" || !/^c[a-z0-9]{10,40}$/.test(requested.draftId) ||
      typeof requested.key !== "string" || requested.key.length > 300 || (requested.revision !== null && typeof requested.revision !== "string")) {
      return Response.json({message:"Invalid AI review request."},{status:400});
    }
    try {
      const result = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(requested.draftId)}/ai-review`, {
        method:"POST",headers:{Authorization:authorization,"Content-Type":"application/json"},
        body:JSON.stringify({key:requested.key,revision:requested.revision,confirm:requested.confirm===true,automatic:requested.automatic===true}),
        signal:AbortSignal.timeout(210000),
      });
      return new Response(await result.text(),{status:result.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    } catch {return Response.json({message:"AI review unavailable; refresh the draft before retrying."},{status:502});}
  }
  if (requested?.intent === "review") {
    if (typeof requested.draftId !== "string" || !/^c[a-z0-9]{10,40}$/.test(requested.draftId) ||
      typeof requested.key !== "string" || requested.key.length > 300 ||
      !["APPROVE", "REJECT", "CHECK", "REOPEN", "REOPEN_DISCARDED", "CANCEL_REVISION"].includes(requested.decision) ||
      (requested.value !== undefined && (!["APPROVE", "CHECK"].includes(requested.decision) ||
        typeof requested.value !== "string" || requested.value.length > 25000)) ||
      (requested.revision != null && typeof requested.revision !== "string") ||
      (requested.note!==undefined&&(typeof requested.note!=="string"||requested.note.length>5000||!["APPROVE","REJECT"].includes(requested.decision))) ||
      (requested.glossaryExceptions !== undefined && (!["APPROVE","CHECK"].includes(requested.decision) || !requested.glossaryExceptions || typeof requested.glossaryExceptions!=="object" || Array.isArray(requested.glossaryExceptions)))) {
      return Response.json({ message: "Invalid review payload." }, { status: 400 });
    }
    try {
      let attestation:Awaited<ReturnType<typeof attestDiscardedReopen>>=null;
      if(requested.decision==="REOPEN_DISCARDED"||requested.decision==="REOPEN"){
        const lookup=await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(requested.draftId)}`,{headers:{Authorization:authorization},signal:AbortSignal.timeout(15000)});
        if(!lookup.ok)return Response.json({message:"Draft unavailable."},{status:lookup.status});
        const draft=await lookup.json() as any;
        const field=draft.selectedFields?.find((f:any)=>f.key===requested.key);
        const identity=parseThemeResourceId(draft.resourceGid);
        if(!field||!(requested.decision==="REOPEN_DISCARDED"?["REJECTED","DISCARDED"]:["APPROVED","PUBLISHED"]).includes(field.itemStatus)||!identity||identity.themeId!==draft.themeId||
          themeCategory(draft.resourceGid)!==draft.resourceType||requested.revision!==(field.reviewRevision??null))
          return Response.json({message:"Discarded field changed or unavailable."},{status:409});
        let failureCode="SOURCE_UNAVAILABLE";
        attestation=await attestDiscardedReopen((q,o)=>admin.graphql(q,o),session.shop,{kind:"THEME",workId:draft.id,field:field.key,gid:draft.resourceGid,key:field.key,digest:field.digest,sourceValue:field.sourceValue,sourceLocale:draft.sourceLocale,targetLocale:draft.targetLocale,revision:field.reviewRevision??null,themeId:draft.themeId,allowDigestRefresh:true,allowSourceRefresh:requested.decision==="REOPEN",onFailure:code=>{failureCode=code;}});
        if(!attestation)return Response.json({code:failureCode,message:failureCode==="FIELD_MISSING"?"Shopify field no longer exists. No proposal was changed.":"Shopify source is unavailable, excluded or ambiguous. No proposal was changed."},{status:409});
      }
      const response = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts/${encodeURIComponent(requested.draftId)}/review`, {
        method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json", ...attestation?.headers },
        body: JSON.stringify({ key: requested.key, decision: requested.decision, value: requested.value, revision: requested.revision, glossaryExceptions: requested.glossaryExceptions,note:requested.note,proof:attestation?.proof }),
        signal: AbortSignal.timeout(15000),
      });
      return new Response(await response.text(), {
        status: response.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    } catch {
      return Response.json({ message: "Unable to store review decision." }, { status: 502 });
    }
  }
  if (requested?.intent !== undefined) return Response.json({ message: "Unknown intent." }, { status: 400 });
  let body: { resourceId?: unknown; themeId?: unknown; locale?: unknown; keys?: unknown };
  try { body = await request.json(); } catch {
    return Response.json({ message: "Invalid request JSON." }, { status: 400 });
  }
  const resourceId = body.resourceId;
  const themeId = body.themeId;
  const locale = body.locale;
  const keys = body.keys;
  if (typeof resourceId !== "string" || typeof themeId !== "string" ||
      typeof locale !== "string" || !Array.isArray(keys) ||
      keys.length < 1 || keys.length > MAX_KEYS ||
      keys.some(key => typeof key !== "string" || !key || key.length > 300) ||
      new Set(keys).size !== keys.length) {
    return Response.json({ message: "Invalid selected theme fields." }, { status: 400 });
  }
  const parsed = parseThemeResourceId(resourceId);
  if (!parsed ||
      parsed.themeId !== themeId || !/^[1-9][0-9]{0,19}$/.test(themeId) ||
      !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale) || locale === "it") {
    return Response.json({ message: "Invalid theme or locale." }, { status: 400 });
  }
  try {
    const response = await admin.graphql(`#graphql
      query AcaThemeDraftVerify($id: ID!, $locale: String!, $themeId: ID!) {
        theme(id: $themeId) { id role }
        translatableResource(resourceId: $id) {
          resourceId
          translatableContent { key value locale type digest }
          translations(locale: $locale) { key value outdated market { id } }
        }
      }`, { variables: { id: resourceId, locale, themeId: `gid://shopify/OnlineStoreTheme/${themeId}` } });
    const result = await response.json() as any;
    if (result.errors?.length) throw new Error("Shopify GraphQL validation error");
    const themeGid = `gid://shopify/OnlineStoreTheme/${themeId}`;
    if (result.data?.theme?.id !== themeGid) {
      return Response.json({ code: "THEME_NOT_FOUND", message: "Shopify theme is not available." }, { status: 404 });
    }
    const resource = result.data?.translatableResource;
    if (!resource || resource.resourceId !== resourceId) {
      return Response.json({ code: "RESOURCE_NOT_FOUND", message: "Shopify theme resource is unavailable." }, { status: 404 });
    }
    const translations = Array.isArray(resource.translations) ? resource.translations : [];
    const fields = Array.isArray(resource.translatableContent) ? resource.translatableContent : [];
    const byKey = new Map<string, any>();
    for (const field of fields) {
      if (typeof field.key === "string" && !byKey.has(field.key)) byKey.set(field.key, field);
    }
    const selectedFields: Array<{ key: string; digest: string }> = [];
    for (const key of keys as string[]) {
      const field = byKey.get(key);
      if (!field || excludedReason(field) || fields.filter((f:any)=>f.key===key).length!==1) {
        return Response.json({ code: "FIELD_NOT_ELIGIBLE", message: "Selected fields are not eligible for translation." }, { status: 409 });
      }
      const matches = translations.filter((t: any) => t.key === key && !t.market);
      const translation = matches[0];
      if (matches.length > 1 || (translation?.value?.trim() && !translation.outdated)) {
        return Response.json({ code: "FIELD_ALREADY_TRANSLATED", message: "A selected field already has a current translation." }, { status: 409 });
      }
      selectedFields.push({ key, digest: field.digest });
    }
    // Payload consists only of verified identifiers and current Shopify digests.
    // No source values or translations are forwarded to the draft storage API.
    const backendResponse = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts`, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ themeId, resourceGid: resourceId, targetLocale: locale, selectedFields }),
      signal: AbortSignal.timeout(15000),
    });
    const resultText = await backendResponse.text();
    return new Response(resultText, {
      status: backendResponse.status,
      headers: { "Content-Type": backendResponse.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[ACA Locale] Theme draft preparation failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return Response.json({ code: "THEME_DRAFT_UNAVAILABLE", message: "Unable to verify or store this theme draft." }, {
      status: 502, headers: { "Cache-Control": "no-store" },
    });
  }
}

export async function loader({ request }: LoaderFunctionArgs) {
  await authenticate.admin(request);
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return Response.json({ message: "Missing Shopify ID token." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id");
  if (id !== null && !/^c[a-z0-9]{10,40}$/.test(id)) return Response.json({ message: "Invalid theme draft ID." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const response = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts${id !== null ? "/" + encodeURIComponent(id) : ""}`, {
      headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ message: "Unable to read theme drafts." }, { status: 502 });
  }
}

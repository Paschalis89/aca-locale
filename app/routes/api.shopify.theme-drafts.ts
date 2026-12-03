import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { parseThemeResourceId } from "./api.shopify.theme-translation-resource";

const TEXT_TYPES = new Set(["SINGLE_LINE_TEXT_FIELD", "MULTI_LINE_TEXT_FIELD", "RICH_TEXT_FIELD"]);
const MAX_KEYS = 50;
const backendUrl = () => process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";

/** R4.7B: tenant-authenticated, Shopify-verified, non-executable draft storage. */
export async function action({ request }: ActionFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  if (request.method !== "POST") return Response.json({ message: "Method not allowed." }, { status: 405 });
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return Response.json({ message: "Missing Shopify ID token." }, { status: 401 });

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
  if (!parsed || parsed.resourceType !== "OnlineStoreThemeJsonTemplate" ||
      parsed.themeId !== themeId || !/^[1-9][0-9]{0,19}$/.test(themeId) ||
      !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale) || locale === "it") {
    return Response.json({ message: "Invalid theme or locale." }, { status: 400 });
  }
  try {
    const response = await admin.graphql(`#graphql
      query AcaThemeDraftVerify($id: ID!, $locale: String!) {
        themes(first: 50) { nodes { id role } }
        translatableResource(resourceId: $id) {
          resourceId
          translatableContent { key value locale type digest }
          translations(locale: $locale) { key outdated market { id } }
        }
      }`, { variables: { id: resourceId, locale } });
    const result = await response.json() as any;
    if (result.errors?.length) throw new Error("Shopify GraphQL validation error");
    const themeGid = `gid://shopify/OnlineStoreTheme/${themeId}`;
    if (!result.data?.themes?.nodes?.some((t: any) => t.id === themeGid)) {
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
      if (!field || field.locale !== "it" || !TEXT_TYPES.has(field.type) ||
          typeof field.value !== "string" || !field.value.trim() ||
          typeof field.digest !== "string" || !field.digest.trim()) {
        return Response.json({ code: "FIELD_NOT_ELIGIBLE", message: "Selected fields are not eligible for translation." }, { status: 409 });
      }
      const translation = translations.find((t: any) => t.key === key && !t.market);
      if (translation && !translation.outdated) {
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
  try {
    const response = await fetch(`${backendUrl()}/api/v1/translations/theme-drafts`, {
      headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ message: "Unable to list theme drafts." }, { status: 502 });
  }
}

import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

/** R4.2: fetch one explicitly selected Shopify theme translation resource; never writes. */
const ALLOWED_TYPES = new Set([
  "OnlineStoreThemeJsonTemplate", "OnlineStoreThemeSectionGroup", "OnlineStoreThemeLocaleContent",
  "OnlineStoreThemeSettingsDataSections", "OnlineStoreThemeSettingsCategory", "OnlineStoreThemeAppEmbed",
]);
const PAGE_SIZE = 20;

/** Shopify theme-resource GIDs may use named paths and a theme_id query string. */
export function parseThemeResourceId(resourceId: string): null | {
  resourceType: string; resourceName: string; themeId: string | null;
} {
  if (!resourceId || resourceId.length > 300 || resourceId.includes("#") || resourceId.includes("%")) return null;
  const match = /^gid:\/\/shopify\/([A-Za-z]+)\/([^?]+)(?:\?(.+))?$/.exec(resourceId);
  if (!match || !ALLOWED_TYPES.has(match[1])) return null;
  const [, resourceType, resourceName, rawQuery] = match;
  const isNumeric = /^[1-9][0-9]*$/.test(resourceName);
  const named = /^[A-Za-z0-9][A-Za-z0-9_.+-]*$/.test(resourceName);
  if (!named) return null;

  const query = rawQuery ? new URLSearchParams(rawQuery) : null;
  if (query && [...query.keys()].length !== new Set(query.keys()).size) return null;
  const keys = query ? [...query.keys()] : [];
  const allowedParams = resourceType === "OnlineStoreThemeSettingsCategory"
    ? ["theme_id", "first_setting_id"] : ["theme_id"];
  if (keys.some(key => !allowedParams.includes(key))) return null;
  const themeId = query?.get("theme_id") ?? null;
  if (themeId !== null && !/^[1-9][0-9]*$/.test(themeId)) return null;

  switch (resourceType) {
    case "OnlineStoreThemeJsonTemplate":
    case "OnlineStoreThemeSectionGroup":
      if (!themeId || !query || keys.length !== 1) return null;
      break;
    case "OnlineStoreThemeSettingsCategory":
      if (!themeId || !query || !query.get("first_setting_id") ||
          !/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(query.get("first_setting_id")!) ||
          keys.length !== 2) return null;
      break;
    case "OnlineStoreThemeLocaleContent":
    case "OnlineStoreThemeSettingsDataSections":
      if (!isNumeric || query) return null;
      return { resourceType, resourceName, themeId: resourceName };
    case "OnlineStoreThemeAppEmbed":
      if (!themeId || keys.length !== 1) return null;
      break;
    default:
      return null;
  }
  return { resourceType, resourceName, themeId };
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const resourceId = url.searchParams.get("resourceId") ?? "";
  const locale = url.searchParams.get("locale")?.trim() ?? "";
  const search = (url.searchParams.get("search") ?? "").trim().slice(0, 120).toLocaleLowerCase();
  const statusFilter = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const requestedPage = Number(url.searchParams.get("page") ?? "1");
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, requestedPage) : 1;
  const identity = parseThemeResourceId(resourceId);
  if (!identity) {
    return Response.json({ code: "INVALID_THEME_RESOURCE_ID", message: "Invalid Shopify theme resource GID." }, {
      status: 400, headers: { "Cache-Control": "no-store" },
    });
  }
  if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)) {
    return Response.json({ message: "Invalid locale." }, { status: 400 });
  }
  if (!["ALL", "TRANSLATED", "MISSING", "OUTDATED", "EMPTY_SOURCE", "URI"].includes(statusFilter)) {
    return Response.json({ message: "Invalid status filter." }, { status: 400 });
  }

  try {
    const response = await admin.graphql(`#graphql
      query AcaLocaleThemeResourcePreview($resourceId: ID!, $locale: String!) {
        translatableResource(resourceId: $resourceId) {
          resourceId
          translatableContent { key value locale type digest }
          translations(locale: $locale) { key value outdated market { id } }
        }
      }
    `, { variables: { resourceId, locale } });
    const json = await response.json() as any;
    if (json.errors?.length) throw new Error("Shopify GraphQL returned errors");
    const resource = json.data?.translatableResource;
    if (!resource || resource.resourceId !== resourceId) {
      return Response.json({ message: "Theme resource not found or inaccessible." }, { status: 404 });
    }
    const translations: any[] = Array.isArray(resource.translations) ? resource.translations : [];
    const fields = ((Array.isArray(resource.translatableContent) ? resource.translatableContent : []) as any[]).map((field) => {
      const source = typeof field.value === "string" ? field.value : "";
      const translation = translations.find(t => t.key === field.key && !t.market);
      const fieldStatus = field.type === "URI" ? "URI" : !source.trim() ? "EMPTY_SOURCE" :
        !translation ? "MISSING" : translation.outdated ? "OUTDATED" : "TRANSLATED";
      return {
        key: String(field.key), type: String(field.type), sourceLocale: String(field.locale ?? ""),
        digest: typeof field.digest === "string" ? field.digest : null,
        status: fieldStatus,
        sourcePreview: source.slice(0, 800), sourceTruncated: source.length > 800,
        translatedPreview: typeof translation?.value === "string" ? translation.value.slice(0, 800) : null,
        translatedTruncated: typeof translation?.value === "string" && translation.value.length > 800,
      };
    });
    const filtered = fields.filter(field =>
      (statusFilter === "ALL" || field.status === statusFilter) &&
      (!search || field.key.toLocaleLowerCase().includes(search) ||
        field.sourcePreview.toLocaleLowerCase().includes(search) ||
        (field.translatedPreview ?? "").toLocaleLowerCase().includes(search))
    );
    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, pages);
    return Response.json({
      readOnly: true, resourceId, locale,
      resourceType: identity.resourceType, resourceName: identity.resourceName, themeId: identity.themeId,
      totalFields: fields.length, matchingFields: filtered.length,
      page: safePage, pages, pageSize: PAGE_SIZE,
      fields: filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
      note: "Previews are plain text and may be truncated. Only global translations are shown. No data is persisted.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ACA Locale] Theme resource preview failed", {
      resourceId, locale, message: error instanceof Error ? error.message : "Unknown error",
    });
    return Response.json({ code: "THEME_RESOURCE_PREVIEW_FAILED", message: "Shopify could not return the selected resource." }, {
      status: 502, headers: { "Cache-Control": "no-store" },
    });
  }
}

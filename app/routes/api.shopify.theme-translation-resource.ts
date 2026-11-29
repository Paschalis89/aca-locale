import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

/** R4.2: fetch one explicitly selected Shopify theme translation resource; never writes. */
const ALLOWED_TYPES = new Set([
  "OnlineStoreThemeJsonTemplate", "OnlineStoreThemeSectionGroup", "OnlineStoreThemeLocaleContent",
  "OnlineStoreThemeSettingsDataSections", "OnlineStoreThemeSettingsCategory", "OnlineStoreThemeAppEmbed",
]);
const PAGE_SIZE = 20;

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const resourceId = url.searchParams.get("resourceId") ?? "";
  const locale = url.searchParams.get("locale")?.trim() ?? "";
  const search = (url.searchParams.get("search") ?? "").trim().slice(0, 120).toLocaleLowerCase();
  const statusFilter = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const requestedPage = Number(url.searchParams.get("page") ?? "1");
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, requestedPage) : 1;
  const match = /^gid:\/\/shopify\/([A-Za-z]+)\/([0-9]+)$/.exec(resourceId);
  if (!match || !ALLOWED_TYPES.has(match[1]) || resourceId.length > 180) {
    return Response.json({ message: "Invalid theme resource ID." }, { status: 400 });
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
          translatableContent { key value locale type }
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

import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { fetchTranslationPage } from "../lib/shopify-translation-scanner.server";

/** R4.1: Shopify-only, read-only audit. Never synchronizes or publishes. */
const THEME_RESOURCE_TYPES = [
  "ONLINE_STORE_THEME_JSON_TEMPLATE",
  "ONLINE_STORE_THEME_SECTION_GROUP",
  "ONLINE_STORE_THEME_LOCALE_CONTENT",
  "ONLINE_STORE_THEME_SETTINGS_DATA_SECTIONS",
  "ONLINE_STORE_THEME_SETTINGS_CATEGORY",
  "ONLINE_STORE_THEME_APP_EMBED",
] as const;

const PAGE_LIMIT = 4; // Maximum 200 Shopify resources per request.
const RESOURCE_SAMPLE_LIMIT = 30;

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const locale = url.searchParams.get("locale")?.trim() ?? "";
  const resourceType = url.searchParams.get("resourceType")?.toUpperCase() ?? "";
  if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)) {
    return Response.json({ message: "Invalid locale." }, { status: 400 });
  }
  if (!THEME_RESOURCE_TYPES.some((type) => type === resourceType)) {
    return Response.json({ message: "Unsupported theme resource type." }, { status: 400 });
  }

  let after: string | null = null;
  const seenCursors = new Set<string>();
  const sample: Array<{ resourceId: string; fields: number; translated: number; missing: number; outdated: number; emptySource: number; excludedUri: number }> = [];
  const summary = {
    resources: 0, fields: 0, actionableFields: 0, translated: 0,
    missing: 0, outdated: 0, emptySource: 0, excludedUri: 0,
    coverage: 100, pagesFetched: 0, truncated: false,
  };
  try {
    for (let pageNumber = 0; pageNumber < PAGE_LIMIT; pageNumber++) {
      const page = await fetchTranslationPage(admin, resourceType, locale, after);
      summary.pagesFetched++;
      for (const resource of page.resources as Array<any>) {
        summary.resources++;
        const item = { resourceId: String(resource.resourceId), fields: 0, translated: 0, missing: 0, outdated: 0, emptySource: 0, excludedUri: 0 };
        const translations: Array<any> = Array.isArray(resource.translations) ? resource.translations : [];
        for (const field of (Array.isArray(resource.translatableContent) ? resource.translatableContent : []) as Array<any>) {
          item.fields++; summary.fields++;
          // URI is counted separately, matching the production job eligibility rule.
          if (field.type === "URI") { item.excludedUri++; summary.excludedUri++; continue; }
          if (typeof field.value !== "string" || !field.value.trim()) {
            item.emptySource++; summary.emptySource++; continue;
          }
          summary.actionableFields++;
          // Market-specific translations are intentionally excluded from global coverage.
          const translated = translations.find((t) => t.key === field.key && !t.market);
          if (!translated) { item.missing++; summary.missing++; }
          else if (translated.outdated) { item.outdated++; summary.outdated++; }
          else { item.translated++; summary.translated++; }
        }
        if (sample.length < RESOURCE_SAMPLE_LIMIT) sample.push(item);
      }
      const next = page.pageInfo.endCursor ?? null;
      if (!page.pageInfo.hasNextPage) break;
      if (!next || seenCursors.has(next)) {
        throw new Error("Shopify pagination returned a missing or repeated cursor.");
      }
      seenCursors.add(next);
      if (pageNumber === PAGE_LIMIT - 1) { summary.truncated = true; break; }
      after = next;
    }
    summary.coverage = summary.actionableFields === 0
      ? 100 : Math.round((summary.translated / summary.actionableFields) * 100);
    return Response.json({
      shop: session.shop, locale, resourceType, summary,
      resourceSample: sample, sampleTruncated: summary.resources > sample.length,
      readOnly: true, persisted: false,
      scopeNote: "Theme IDs may belong to unpublished themes. This audit does not identify the live theme.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ACA Locale] Theme coverage audit failed", {
      resourceType, locale,
      message: error instanceof Error ? error.message : "Unknown Shopify GraphQL error",
    });
    return Response.json({
      code: "THEME_COVERAGE_AUDIT_FAILED",
      message: "Shopify could not return this theme resource category. Verify the app scopes and resource availability.",
      resourceType,
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

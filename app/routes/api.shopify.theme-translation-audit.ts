import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

/** Theme-scoped translations via Shopify's parent -> nested relationship. GET only. */
const THEME_GID = /^gid:\/\/shopify\/OnlineStoreTheme\/[0-9]+$/;
const LOCALE = /^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
const PAGE_SIZE = 12;
const ALLOWED_THEME_TYPES = new Set([
  "OnlineStoreThemeJsonTemplate", "OnlineStoreThemeSectionGroup", "OnlineStoreThemeLocaleContent",
  "OnlineStoreThemeSettingsDataSections", "OnlineStoreThemeSettingsCategory", "OnlineStoreThemeAppEmbed",
]);

type Original = { key: string; value: string | null; type: string; locale: string };
type Translation = { key: string; value: string | null; outdated: boolean; market: { id: string } | null };
type Nested = {
  resourceId: string;
  translatableContent: Original[];
  translations: Translation[];
};
type Count = { translated: number; missing: number; outdated: number; emptySource: number; uri: number; fields: number };

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  const themeId = params.get("themeId") ?? "";
  const locale = (params.get("locale") ?? "").trim();
  const after = params.get("after") ?? null;
  if (!THEME_GID.test(themeId) || !LOCALE.test(locale) || (after !== null && (after.length > 1024 || !after))) {
    return Response.json({ code: "INVALID_ARGUMENTS", message: "Invalid theme ID, locale or cursor." }, { status: 400 });
  }
  // Session metadata can lag behind Shopify's granted scopes after an app version update.
  // Shopify is the authority; never infer authorization solely from session.scope.
  try {
    const permissionResponse = await admin.graphql(`#graphql
      query AcaLocaleGrantedThemeAuditScopes {
        currentAppInstallation { accessScopes { handle } }
      }
    `);
    const permissionJson = await permissionResponse.json() as {
      errors?: Array<{ message?: string }>;
      data?: { currentAppInstallation?: { accessScopes?: Array<{ handle: string }> } | null };
    };
    if (permissionJson.errors?.length || !permissionJson.data?.currentAppInstallation?.accessScopes) {
      throw new Error("Could not verify granted Shopify access scopes.");
    }
    const grantedScopes = new Set(permissionJson.data.currentAppInstallation.accessScopes.map(s => s.handle));
    if (!grantedScopes.has("read_themes") || !grantedScopes.has("read_translations")) {
      return Response.json({
        code: "SCOPES_REQUIRED",
        message: "Shopify has not granted read_themes and read_translations. Reauthorize the app before auditing theme translations.",
        missingScopes: ["read_themes", "read_translations"].filter(scope => !grantedScopes.has(scope)),
      }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    const response = await admin.graphql(`#graphql
      query AcaLocaleThemeTranslationAudit($themeId: ID!, $locale: String!, $after: String) {
        theme(id: $themeId) { id name role updatedAt }
        translatableResource(resourceId: $themeId) {
          resourceId
          nestedTranslatableResources(first: 12, after: $after) {
            nodes {
              resourceId
              translatableContent { key value type locale }
              translations(locale: $locale) { key value outdated market { id } }
            }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    `, { variables: { themeId, locale, after } });
    const json = await response.json() as {
      errors?: Array<{ message?: string }>;
      data?: {
        theme?: { id: string; name: string; role: string; updatedAt: string | null } | null;
        translatableResource?: {
          resourceId: string;
          nestedTranslatableResources: {
            nodes: Nested[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
        } | null;
      };
    };
    if (json.errors?.length) throw new Error("Shopify returned GraphQL errors: " + json.errors.map(e => e.message).join("; ").slice(0, 350));
    const theme = json.data?.theme;
    const parent = json.data?.translatableResource;
    if (!theme || theme.id !== themeId) return Response.json({ code: "THEME_NOT_FOUND", message: "Theme not found." }, { status: 404 });
    if (!parent || parent.resourceId !== themeId || !parent.nestedTranslatableResources) {
      return Response.json({ code: "THEME_TRANSLATIONS_UNAVAILABLE", message: "Shopify does not expose nested translation resources for this theme." }, { status: 422 });
    }
    const connection = parent.nestedTranslatableResources;
    if (!Array.isArray(connection.nodes) || !connection.pageInfo || connection.nodes.length > PAGE_SIZE) throw new Error("Unexpected nested resources response.");
    if (connection.pageInfo.hasNextPage && !connection.pageInfo.endCursor) throw new Error("Missing next page cursor.");

    const totals: Count = { translated: 0, missing: 0, outdated: 0, emptySource: 0, uri: 0, fields: 0 };
    const resources = connection.nodes.map(node => {
      const typename = /^gid:\/\/shopify\/([A-Za-z]+)\//.exec(node.resourceId)?.[1] ?? "Unknown";
      const originals = Array.isArray(node.translatableContent) ? node.translatableContent : [];
      const translations = Array.isArray(node.translations) ? node.translations : [];
      const counts: Count = { translated: 0, missing: 0, outdated: 0, emptySource: 0, uri: 0, fields: 0 };
      const fields = originals.map(original => {
        const translation = translations.find(t => t.key === original.key && t.market == null);
        const source = original.value ?? "";
        const status = original.type === "URI" ? "URI" : !source.trim() ? "EMPTY_SOURCE" :
          !translation || !translation.value?.trim() ? "MISSING" : translation.outdated ? "OUTDATED" : "TRANSLATED";
        counts.fields += 1;
        if (status === "URI") counts.uri++;
        else if (status === "EMPTY_SOURCE") counts.emptySource++;
        else if (status === "MISSING") counts.missing++;
        else if (status === "OUTDATED") counts.outdated++;
        else counts.translated++;
        return {
          key: original.key, type: original.type, status, sourceLocale: original.locale,
          sourcePreview: source.slice(0, 200), translationPreview: translation?.value?.slice(0, 200) ?? null,
          previewTruncated: source.length > 200 || (translation?.value?.length ?? 0) > 200,
        };
      });
      (Object.keys(totals) as Array<keyof Count>).forEach(key => { totals[key] += counts[key]; });
      // Priority preview: missing and outdated fields first, then stable translated examples.
      const sample = fields.sort((a, b) => {
        const weight = (s: string) => s === "MISSING" ? 0 : s === "OUTDATED" ? 1 : s === "TRANSLATED" ? 2 : 3;
        return weight(a.status) - weight(b.status);
      }).slice(0, 8);
      return { resourceId: node.resourceId, type: typename, recognizedType: ALLOWED_THEME_TYPES.has(typename), counts, sample, sampleTruncated: fields.length > sample.length };
    });
    return Response.json({
      readOnly: true, theme, themeId, locale, relationship: "SHOPIFY_NESTED_TRANSLATABLE_RESOURCES",
      resources, pageSummary: totals, resourceCount: resources.length,
      hasNextPage: !!connection.pageInfo.hasNextPage,
      nextCursor: connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null,
      complete: !connection.pageInfo.hasNextPage && !after,
      note: "Counts represent only the fetched page. No jobs, database updates, theme edits or translation publication.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ACA Locale] Theme translation audit failed", {
      shop: session.shop, themeId, message: error instanceof Error ? error.message : "Unknown error",
    });
    return Response.json({ code: "THEME_TRANSLATION_AUDIT_FAILED", message: "Unable to read nested translatable resources for the selected theme. Check Shopify permissions and API availability." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

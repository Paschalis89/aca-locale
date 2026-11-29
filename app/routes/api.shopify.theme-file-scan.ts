import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

/** Theme-scoped LIVE inventory. GET only: never syncs, generates jobs, or publishes translations. */
const THEME_GID = /^gid:\/\/shopify\/OnlineStoreTheme\/[0-9]+$/;
const MAX_PAGES = 12;
const PAGE_SIZE = 100;
const FILES_TO_INCLUDE = ["templates/*.json", "sections/*.json", "config/settings_data.json", "locales/*.json", "locales/*.default.json", "snippets/*.liquid"];

type FileRow = { filename: string; size: string | number; updatedAt: string | null };

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const themeId = url.searchParams.get("themeId") ?? "";
  if (!THEME_GID.test(themeId)) {
    return Response.json({ code: "INVALID_THEME_ID", message: "Invalid Shopify theme ID." }, { status: 400 });
  }
  if (!new Set((session.scope ?? "").split(",").map(s => s.trim())).has("read_themes")) {
    return Response.json({ code: "READ_THEMES_REQUIRED", message: "Shopify read_themes permission is required." }, { status: 403 });
  }

  try {
    let cursor: string | null = null;
    const seen = new Set<string>();
    const files: FileRow[] = [];
    let truncated = false;
    let themeInfo: { id: string; name: string; role: string; updatedAt: string | null } | null = null;

    for (let i = 0; i < MAX_PAGES; i++) {
      const response = await admin.graphql(`#graphql
        query AcaLocaleThemeScopedFileScan($themeId: ID!, $after: String, $filenames: [String!]!) {
          theme(id: $themeId) {
            id name role updatedAt
            files(first: 100, after: $after, filenames: $filenames) {
              nodes { filename size updatedAt }
              pageInfo { hasNextPage endCursor }
              userErrors { code filename }
            }
          }
        }
      `, { variables: { themeId, after: cursor, filenames: FILES_TO_INCLUDE } });
      const result = await response.json() as {
        data?: { theme?: {
          id: string; name: string; role: string; updatedAt: string | null;
          files: { nodes: FileRow[]; pageInfo: { hasNextPage: boolean; endCursor: string | null }; userErrors?: Array<{ code: string; filename: string | null }> } | null;
        } | null };
        errors?: unknown;
      };
      const theme = result.data?.theme;
      if (result.errors || !theme || !theme.files || theme.id !== themeId || theme.files.userErrors?.length) {
        throw new Error("Shopify could not return the requested theme files.");
      }
      themeInfo = { id: theme.id, name: theme.name, role: theme.role, updatedAt: theme.updatedAt };
      files.push(...theme.files.nodes);
      if (!theme.files.pageInfo.hasNextPage) break;
      const next = theme.files.pageInfo.endCursor;
      if (!next || seen.has(next)) throw new Error("Invalid Shopify cursor in theme files pagination.");
      seen.add(next);
      cursor = next;
      if (i === MAX_PAGES - 1) truncated = true;
    }

    const groups = {
      templates: files.filter(f => f.filename.startsWith("templates/") && f.filename.endsWith(".json")).length,
      sections: files.filter(f => f.filename.startsWith("sections/") && f.filename.endsWith(".json")).length,
      locales: files.filter(f => f.filename.startsWith("locales/") && f.filename.endsWith(".json")).length,
      snippets: files.filter(f => f.filename.startsWith("snippets/") && f.filename.endsWith(".liquid")).length,
      settings: files.filter(f => f.filename === "config/settings_data.json").length,
    };
    return Response.json({
      theme: themeInfo, groups, totalFiles: files.length, files: files.slice(0, 120),
      filesTruncated: files.length > 120, truncated, readOnly: true, persisted: false,
      translationCoverageCalculated: false,
      note: "Theme-specific file inventory only. Translation status and GitHub branch association are not verified; no translation jobs or writes are performed.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ACA Locale] Theme-scoped file inventory failed", { shop: session.shop, themeId, message: error instanceof Error ? error.message : "Unknown error" });
    return Response.json({ code: "THEME_FILE_SCAN_FAILED", message: "Unable to read files for the selected Shopify theme. Check theme availability and read_themes permission." },
      { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

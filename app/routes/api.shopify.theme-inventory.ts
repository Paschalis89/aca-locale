import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

/** R4.4: read-only theme metadata; never writes theme files, translations or local DB. */
export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const scopes = new Set((session.scope ?? "").split(",").map(s => s.trim()));
  const shop = session.shop ?? "";
  const trustedShopDomain = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop);
  const shopifyAdminThemesUrl = trustedShopDomain ? `https://${shop}/admin/themes` : null;
  const base = { readOnly: true as const, shopifyAdminThemesUrl };

  // Scope gating prevents unauthorised GraphQL requests and noisy 502 errors.
  if (!scopes.has("read_themes")) {
    return Response.json({ ...base, access: "SCOPE_REQUIRED", requiredScope: "read_themes", themes: [], truncated: false },
      { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const response = await admin.graphql(`#graphql
      query AcaLocaleR44ThemeInventory {
        themes(first: 50) {
          nodes { id name role updatedAt }
          pageInfo { hasNextPage }
        }
      }
    `);
    const payload = await response.json() as {
      data?: { themes?: { nodes?: Array<{ id: string; name: string; role: string; updatedAt?: string | null }>; pageInfo?: { hasNextPage?: boolean } } };
      errors?: unknown;
    };
    if (payload.errors || !payload.data?.themes?.nodes) {
      throw new Error("Shopify theme inventory query failed.");
    }
    const themes = payload.data.themes.nodes.map(theme => ({
      id: String(theme.id), name: String(theme.name), role: String(theme.role), updatedAt: theme.updatedAt ?? null,
    }));
    return Response.json({ ...base, access: "AVAILABLE", themes, truncated: Boolean(payload.data.themes.pageInfo?.hasNextPage) },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ACA Locale] Shopify theme inventory read failed", { message: error instanceof Error ? error.message : "Unknown error" });
    return Response.json({ ...base, code: "SHOPIFY_THEME_INVENTORY_UNAVAILABLE", message: "Unable to read Shopify theme metadata. Verify read_themes permission and API availability." },
      { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

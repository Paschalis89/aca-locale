import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  resourceIdentity,
  resolveStorefrontPreview,
  type StorefrontPreview,
} from "../lib/resource-destinations";

export const query = `#graphql
query AcaResourceLinks($id: ID!, $locale: String!, $withMarkets: Boolean!) {
  shop { primaryDomain { url } }
  shopLocales { locale primary published }
  node(id: $id) {
    id
    __typename
    ... on Product { handle onlineStoreUrl translations(locale: $locale) { key value } }
    ... on Collection { handle translations(locale: $locale) { key value } }
    ... on Article { handle isPublished blog { handle translations(locale: $locale) { key value } } translations(locale: $locale) { key value } }
    ... on Blog { handle translations(locale: $locale) { key value } }
    ... on Page { handle isPublished translations(locale: $locale) { key value } }
  }
  markets(first: 50) @include(if: $withMarkets) { nodes { status webPresences(first: 10) { nodes { rootUrls { locale url } } } } }
}
`;

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  const id = params.get("gid") ?? "";
  const locale = params.get("locale") ?? "";
  const identity = resourceIdentity(id);
  const send = (preview: StorefrontPreview, status = 200) =>
    Response.json(
      preview,
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
  if (!identity || identity.theme || !/^[a-zA-Z0-9_-]{2,35}$/.test(locale))
    return send({ links: [], reason: null }, 400);
  const withMarkets = !!session.scope
    ?.split(",")
    .some((s: string) => s.trim() === "read_markets" || s.trim() === "write_markets");
  try {
    const response = await admin.graphql(query, {
      variables: { id, locale, withMarkets },
    });
    const result = await response.json();
    if (("errors" in result && result.errors) || !result.data)
      return send({ links: [], reason: null }, 502);
    return send(resolveStorefrontPreview(result.data, id, locale));
  } catch {
    return send({ links: [], reason: null }, 502);
  }
}

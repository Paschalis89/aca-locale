const routes: Record<string, string> = {
  Product: "products",
  Collection: "collections",
  Page: "pages",
  Article: "content/articles",
  Blog: "content/blogs",
  OnlineStoreTheme: "themes",
};

export function resourceIdentity(gid?: string) {
  const match = gid?.match(
    /^gid:\/\/shopify\/(Product|Collection|Page|Article|Blog|OnlineStoreTheme)\/([1-9]\d{0,19})$/,
  );
  if (!match) return null;
  const [, kind, id] = match;
  const theme = kind === "OnlineStoreTheme";
  return {
    kind,
    id,
    theme,
    path: routes[kind] + "/" + id + (theme ? "/editor" : ""),
  };
}

export function adminDestination(shop: string, gid?: string) {
  const resource = resourceIdentity(gid);
  const domain = shop.match(/^([a-z0-9][a-z0-9-]*)\.myshopify\.com$/i);
  return domain && resource
    ? "https://admin.shopify.com/store/" + domain[1] + "/" + resource.path
    : null;
}

type Handle = {
  handle: string;
  translations?: { key: string; value?: string | null }[];
};
type NodeInfo = Handle & {
  id: string;
  __typename: string;
  isPublished?: boolean;
  onlineStoreUrl?: string | null;
  blog?: Handle;
};
export type ResourceData = {
  node?: NodeInfo | null;
  shop?: { primaryDomain: { url: string } };
  shopLocales?: Array<{ locale: string; primary: boolean; published: boolean }>;
  markets?: {
    nodes: Array<{
      status: string;
      webPresences: {
        nodes: Array<{ rootUrls: Array<{ locale: string; url: string }> }>;
      };
    }>;
  };
};
export type Destination = { locale: string; url: string };

function safeRoot(input?: string) {
  if (!input) return null;
  try {
    const url = new URL(input);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    return url.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function segment(item: Handle | undefined, translated: boolean) {
  const slug =
    (translated &&
      item?.translations?.find((t) => t.key === "handle")?.value) ||
    item?.handle;
  return slug && /^[\p{L}\p{M}\p{N}_-]+$/u.test(slug)
    ? encodeURIComponent(slug)
    : null;
}

// Resolve only from authenticated Shopify data. Never invent locale prefixes or use a draft value.
export function storefrontDestinations(
  data: ResourceData,
  gid: string,
  target: string,
): Destination[] {
  const identity = resourceIdentity(gid);
  const node = data.node;
  if (
    !identity ||
    identity.theme ||
    !node ||
    node.id !== gid ||
    node.__typename !== identity.kind
  )
    return [];
  const kind = identity.kind;
  if (kind === "Product" && !safeRoot(node.onlineStoreUrl ?? undefined))
    return [];
  if ((kind === "Article" || kind === "Page") && node.isPublished !== true)
    return [];
  const output = new Map<string, Destination>();
  for (const language of data.shopLocales ?? []) {
    if (
      !language.published ||
      (!language.primary && language.locale !== target)
    )
      continue;
    const slug = segment(node, !language.primary);
    const blog = segment(node.blog, !language.primary);
    if (!slug || (kind === "Article" && !blog)) continue;
    const path =
      kind === "Article"
        ? "blogs/" + blog + "/" + slug
        : kind === "Blog"
          ? "blogs/" + slug
          : routes[kind] + "/" + slug;
    const roots = (data.markets?.nodes ?? [])
      .filter((m) => m.status === "ACTIVE")
      .flatMap((m) => m.webPresences.nodes.flatMap((p) => p.rootUrls))
      .filter((root) => root.locale === language.locale)
      .map((r) => safeRoot(r.url));
    if (language.primary && !roots.some(Boolean))
      roots.push(safeRoot(data.shop?.primaryDomain.url));
    for (const root of roots) {
      if (!root) continue;
      const url = root + "/" + path;
      if (!output.has(url)) output.set(url, { locale: language.locale, url });
    }
  }
  return [...output.values()];
}

export type PreviewGroup = { locale: string; links: Array<Destination & { label: string }> };
/** Presentation only: keep actual resolved, published URLs; never infer a market or generate a URL. */
export function groupStorePreviews(links: Destination[], gid: string): PreviewGroup[] {
  const identity=resourceIdentity(gid);
  const marker=identity?.kind==="Article"||identity?.kind==="Blog"?"blogs":
    identity?.kind==="Product"?"products":identity?.kind==="Collection"?"collections":
    identity?.kind==="Page"?"pages":null;
  const pathLength=identity?.kind==="Article"?3:2;
  const groups=new Map<string,PreviewGroup>();
  const seen=new Set<string>();
  for(const link of links){
    if(!link||typeof link.url!=="string"||typeof link.locale!=="string"||!link.locale.trim())continue;
    let url:URL;
    try{url=new URL(link.url);}catch{continue;}
    if(url.protocol!=="https:"||url.username||url.password||url.port||url.search||url.hash||seen.has(link.url))continue;
    seen.add(link.url);
    // Show the actual domain and locale/market prefix, omitting only the known content path.
    const segments=url.pathname.split("/").filter(Boolean);
    const suffix=segments.slice(-pathLength);
    const prefix=marker&&suffix.length===pathLength&&suffix[0]===marker?segments.slice(0,-pathLength):segments;
    const label=url.host+(prefix.length?"/"+prefix.join("/"):"");
    const group=groups.get(link.locale)??{locale:link.locale,links:[]};
    group.links.push({...link,label});
    groups.set(link.locale,group);
  }
  return [...groups.values()];
}

/** Locale names are labels, not market availability claims. */
export function previewLanguageName(locale:string,it:boolean):string {
  try {
    const name=new Intl.DisplayNames([it?"it":"en"],{type:"language"}).of(locale);
    return name?name.charAt(0).toUpperCase()+name.slice(1)+" ("+locale.toUpperCase()+")":locale.toUpperCase();
  } catch {return locale.toUpperCase();}
}

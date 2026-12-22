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

export type PreviewUnavailableReason =
  | "RESOURCE_UNAVAILABLE"
  | "PRODUCT_NO_ONLINE_STORE_URL"
  | "RESOURCE_NOT_PUBLISHED"
  | "LOCALE_UNAVAILABLE"
  | "LOCALE_UNPUBLISHED"
  | "MARKET_DATA_UNAVAILABLE"
  | "MARKET_URL_UNAVAILABLE"
  | "HANDLE_UNAVAILABLE"
  | "LOCALE_URL_AMBIGUOUS";
export type StorefrontPreview = { links: Destination[]; reason: PreviewUnavailableReason | null };

// Resolve only from authenticated Shopify data. Never invent locale prefixes or use a draft value.
// A reason describes why we could not construct a verified TARGET-language link, even when
// the original-language link remains available. It is not proof of the resource's live HTTP status.
export function resolveStorefrontPreview(
  data: ResourceData,
  gid: string,
  target: string,
): StorefrontPreview {
  const identity = resourceIdentity(gid);
  const node = data.node;
  const unavailable = (reason: PreviewUnavailableReason): StorefrontPreview => ({ links: [], reason });
  if (!identity || identity.theme || !node || node.id !== gid || node.__typename !== identity.kind)
    return unavailable("RESOURCE_UNAVAILABLE");
  const kind = identity.kind;
  if (kind === "Product" && !safeRoot(node.onlineStoreUrl ?? undefined))
    return unavailable("PRODUCT_NO_ONLINE_STORE_URL");
  if ((kind === "Article" || kind === "Page") && node.isPublished !== true)
    return unavailable("RESOURCE_NOT_PUBLISHED");

  const output = new Map<string, Destination>();
  const targetLanguage = data.shopLocales?.find(language => language.locale === target);
  let reason: PreviewUnavailableReason | null = targetLanguage
    ? targetLanguage.published ? "MARKET_URL_UNAVAILABLE" : "LOCALE_UNPUBLISHED"
    : "LOCALE_UNAVAILABLE";
  for (const language of data.shopLocales ?? []) {
    if (!language.published || (!language.primary && language.locale !== target)) continue;
    const isTarget = language.locale === target;
    const slug = segment(node, !language.primary);
    const blog = segment(node.blog, !language.primary);
    if (!slug || (kind === "Article" && !blog)) {
      if (isTarget) reason = "HANDLE_UNAVAILABLE";
      continue;
    }
    const path = kind === "Article" ? "blogs/" + blog + "/" + slug
      : kind === "Blog" ? "blogs/" + slug : routes[kind] + "/" + slug;
    const roots = (data.markets?.nodes ?? [])
      .filter(m => m.status === "ACTIVE")
      .flatMap(m => m.webPresences.nodes.flatMap(p => p.rootUrls))
      .filter(root => root.locale === language.locale)
      .map(r => safeRoot(r.url));
    if (language.primary && !roots.some(Boolean))
      roots.push(safeRoot(data.shop?.primaryDomain.url));
    if (isTarget && !roots.some(Boolean))
      reason = data.markets ? "MARKET_URL_UNAVAILABLE" : "MARKET_DATA_UNAVAILABLE";
    for (const root of roots) {
      if (!root) continue;
      const url = root + "/" + path;
      if (!output.has(url)) output.set(url, { locale: language.locale, url });
      else if (isTarget && output.get(url)?.locale !== target) reason = "LOCALE_URL_AMBIGUOUS";
    }
  }
  const links = [...output.values()];
  return { links, reason: links.some(link => link.locale === target) ? null : reason };
}

/** Backward-compatible URL-only helper used by existing callers/tests. */
export function storefrontDestinations(data: ResourceData, gid: string, target: string): Destination[] {
  return resolveStorefrontPreview(data, gid, target).links;
}

export function previewUnavailableMessage(reason: string | null | undefined, it: boolean): string {
  const messages: Record<PreviewUnavailableReason, [string,string]> = {
    RESOURCE_UNAVAILABLE: ["Shopify non ha restituito la risorsa richiesta. Verifica che esista ancora e sia accessibile.", "Shopify did not return the requested resource. Check that it still exists and is accessible."],
    PRODUCT_NO_ONLINE_STORE_URL: ["Shopify non restituisce un URL pubblico per questo prodotto. Verifica la sua disponibilità sul canale Negozio online.", "Shopify did not return a public URL for this product. Check its availability on the Online Store channel."],
    RESOURCE_NOT_PUBLISHED: ["La risorsa non risulta pubblicata sul negozio online.", "The resource is not reported as published to the online store."],
    LOCALE_UNAVAILABLE: ["La lingua selezionata non compare tra quelle restituite da Shopify.", "The selected language was not returned by Shopify."],
    LOCALE_UNPUBLISHED: ["La lingua selezionata non risulta pubblicata su Shopify.", "The selected language is not reported as published on Shopify."],
    MARKET_DATA_UNAVAILABLE: ["Shopify non ha restituito i dati dei mercati necessari per verificare l'indirizzo di questa lingua.", "Shopify did not return the market data needed to verify the URL for this language."],
    MARKET_URL_UNAVAILABLE: ["Nessun indirizzo pubblico verificabile per questa lingua nei mercati attivi restituiti da Shopify.", "No verifiable public URL for this language in the active markets returned by Shopify."],
    HANDLE_UNAVAILABLE: ["Shopify non ha restituito un percorso valido per questa risorsa nella lingua selezionata.", "Shopify did not return a valid path for this resource in the selected language."],
    LOCALE_URL_AMBIGUOUS: ["Lo stesso indirizzo risulta associato a più lingue. Non è possibile verificare un'anteprima distinta per la lingua selezionata.", "The same URL is associated with multiple languages. A distinct preview for the selected language could not be verified."],
  };
  const entry = reason && Object.prototype.hasOwnProperty.call(messages,reason)
    ? messages[reason as PreviewUnavailableReason] : undefined;
  return entry?.[it ? 0 : 1] ?? (it ? "Anteprima pubblica non disponibile per la lingua selezionata." : "No public preview for the selected language.");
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

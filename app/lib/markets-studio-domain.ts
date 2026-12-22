import type { ShopifyLocaleSnapshot } from "./market-localization";

export type LocaleFilter = "all" | "published" | "unpublished" | "unknown";
export function localeStatus(item: ShopifyLocaleSnapshot): Exclude<LocaleFilter, "all"> {
  return item.published === true ? "published" : item.published === false ? "unpublished" : "unknown";
}
export function displayName(code: string, language: "it" | "en", type: "language" | "region", fallback?: string) {
  try {
    const name = new Intl.DisplayNames([language], { type, fallback: "none" }).of(code.replace(/_/g, "-"));
    if (name) return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
  } catch { /* Invalid or unsupported code: use Shopify's supplied label. */ }
  return fallback || code;
}
export function localeCounts(locales: ShopifyLocaleSnapshot[]) {
  return locales.reduce((counts, item) => {
    counts[localeStatus(item)]++;
    return counts;
  }, { published: 0, unpublished: 0, unknown: 0 });
}
export function filterLocales(locales: ShopifyLocaleSnapshot[], query: string, filter: LocaleFilter, language: "it" | "en") {
  const needle = query.trim().toLocaleLowerCase(language);
  const rank = (item: ShopifyLocaleSnapshot) => item.primary === true ? 0 : localeStatus(item) === "published" ? 1 : localeStatus(item) === "unpublished" ? 2 : 3;
  const name = (item: ShopifyLocaleSnapshot) => displayName(item.locale, language, "language", item.name);
  return locales.filter(item =>
    (filter === "all" || localeStatus(item) === filter) &&
    (!needle || [item.locale,item.name??"",name(item)].some(value => value.toLocaleLowerCase(language).includes(needle))))
    .sort((a,b) => rank(a)-rank(b) || name(a).localeCompare(name(b),language) || a.locale.localeCompare(b.locale));
}

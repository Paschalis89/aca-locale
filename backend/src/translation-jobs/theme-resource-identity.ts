export const THEME_TYPES = {
  OnlineStoreThemeJsonTemplate: "ONLINE_STORE_THEME_JSON_TEMPLATE",
  OnlineStoreThemeSectionGroup: "ONLINE_STORE_THEME_SECTION_GROUP",
  OnlineStoreThemeLocaleContent: "ONLINE_STORE_THEME_LOCALE_CONTENT",
  OnlineStoreThemeSettingsDataSections: "ONLINE_STORE_THEME_SETTINGS_DATA_SECTIONS",
  OnlineStoreThemeSettingsCategory: "ONLINE_STORE_THEME_SETTINGS_CATEGORY",
  OnlineStoreThemeAppEmbed: "ONLINE_STORE_THEME_APP_EMBED",
} as const;
const ALLOWED_TYPES = new Set([
  "OnlineStoreThemeJsonTemplate", "OnlineStoreThemeSectionGroup", "OnlineStoreThemeLocaleContent",
  "OnlineStoreThemeSettingsDataSections", "OnlineStoreThemeSettingsCategory", "OnlineStoreThemeAppEmbed",
]);

/** Shopify theme-resource GIDs may use named paths and a theme_id query string. */
export function parseThemeResourceId(resourceId: string): null | {
  resourceType: keyof typeof THEME_TYPES; resourceName: string; themeId: string;
} {
  if (!resourceId || resourceId.length > 300 || resourceId.includes("#") || resourceId.includes("%")) return null;
  const match = /^gid:\/\/shopify\/([A-Za-z]+)\/([^?]+)(?:\?(.+))?$/.exec(resourceId);
  if (!match || !ALLOWED_TYPES.has(match[1])) return null;
  const [, rawType, resourceName, rawQuery] = match;
  const resourceType = rawType as keyof typeof THEME_TYPES;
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
  return themeId ? { resourceType, resourceName, themeId } : null;
}


export function themeCategory(gid: string) {
  const identity = parseThemeResourceId(gid);
  return identity ? THEME_TYPES[identity.resourceType] : null;
}

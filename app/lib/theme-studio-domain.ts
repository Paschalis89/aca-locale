import { parseThemeResourceId, THEME_TYPES } from "./theme-resource-identity";

export const THEME_CATEGORIES = [
  { type: THEME_TYPES.OnlineStoreThemeJsonTemplate, it: "Template delle pagine", en: "Page templates", descIt: "Homepage, banner, FAQ e contenuti personalizzati.", descEn: "Home page, banners, FAQs and custom content.", icon: "▤" },
  { type: THEME_TYPES.OnlineStoreThemeSectionGroup, it: "Header, footer e sezioni comuni", en: "Header, footer & shared sections", descIt: "Annunci, newsletter e sezioni condivise.", descEn: "Announcements, newsletters and shared sections.", icon: "▥" },
  { type: THEME_TYPES.OnlineStoreThemeLocaleContent, it: "Testi dell'interfaccia", en: "Interface text", descIt: "Carrello, ricerca, pulsanti e messaggi del tema.", descEn: "Cart, search, buttons and theme messages.", icon: "Aa" },
  { type: THEME_TYPES.OnlineStoreThemeSettingsDataSections, it: "Sezioni globali", en: "Global sections", descIt: "Blocchi statici e contenuti riutilizzati.", descEn: "Static sections and reused content.", icon: "▧" },
  { type: THEME_TYPES.OnlineStoreThemeSettingsCategory, it: "Impostazioni del tema", en: "Theme settings", descIt: "Testi configurabili a livello globale.", descEn: "Globally configurable text.", icon: "⚙" },
  { type: THEME_TYPES.OnlineStoreThemeAppEmbed, it: "Applicazioni integrate", en: "App embeds", descIt: "Testi resi disponibili dalle app esterne.", descEn: "Text exposed by embedded apps.", icon: "⊞" },
] as const;
export type ThemeCategory = typeof THEME_CATEGORIES[number]["type"];
export type FieldState = "MISSING"|"OUTDATED"|"TRANSLATED"|"EXCLUDED";
export type ThemeOriginal = {key:string;value:string|null;locale:string;type:string;digest:string};
export type ThemeTarget = {key:string;value:string|null;outdated:boolean;market?: {id:string}|null};
export type DraftIndex = {id:string;resourceGid:string;status:string;archived:boolean;fields:{key:string;status:string}[]};
export type StudioField = {key:string;type:string;sourceLocale:string;digest:string|null;status:FieldState;reason:string|null;sourcePreview:string;translatedPreview:string|null;sourceTruncated:boolean;translatedTruncated:boolean;assigned:boolean;blocked:boolean;proposalStatus?:string};
export type Counts = {fields:number;translated:number;missing:number;outdated:number;excluded:number;assigned:number;available:number;blocked:number};
export const emptyCounts = ():Counts => ({fields:0,translated:0,missing:0,outdated:0,excluded:0,assigned:0,available:0,blocked:0});
export const textTypes = new Set(["SINGLE_LINE_TEXT_FIELD","MULTI_LINE_TEXT_FIELD","RICH_TEXT_FIELD"]);
export function excludedReason(field:ThemeOriginal):string|null {
  if(field.type==="URI")return "URI";
  if(!textTypes.has(field.type))return "TYPE";
  if(field.locale!=="it")return "SOURCE_LOCALE";
  if(typeof field.value!=="string"||!field.value.trim())return "EMPTY";
  if(typeof field.digest!=="string"||!field.digest.trim()||field.digest.length>256||!field.key||field.key.length>300||field.value.length>25000)return "LIMIT";
  if(/^\s*(?:shopify:\/\/|https?:\/\/|gid:\/\/|mailto:|tel:)/i.test(field.value)||
     /<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(field.value)||
     /\{[%{][\s\S]*?[%}]\}/.test(field.value)||
     /^\s*[\[{]/.test(field.value)&&/"(?:type|children|blocks)"\s*:/.test(field.value))return "TECHNICAL";
  return null;
}
export function classifyThemeField(field:ThemeOriginal, targets:ThemeTarget[], draft?:DraftIndex):StudioField {
  const global=targets.filter(t=>t.key===field.key&&!t.market);
  const target=global.length===1?global[0]:undefined;
  const reason=excludedReason(field)??(global.length>1||target&&typeof target.outdated!=="boolean"?"AMBIGUOUS":null);
  const status:FieldState=reason?"EXCLUDED":!target||typeof target.value!=="string"||!target.value.trim()?"MISSING":target.outdated?"OUTDATED":"TRANSLATED";
  const proposal=draft?.fields.find(f=>f.key===field.key);
  const source=field.value??"";
  return {key:field.key,type:field.type,sourceLocale:field.locale,digest:field.digest??null,status,reason,
    sourcePreview:source.slice(0,800),translatedPreview:typeof target?.value==="string"?target.value.slice(0,800):null,
    sourceTruncated:source.length>800,translatedTruncated:(target?.value?.length??0)>800,
    assigned:!!proposal,blocked:!!draft&&(draft.archived||["TRANSLATING","PUBLISHING"].includes(draft.status)||draft.fields.length>=1000),proposalStatus:proposal?.status};
}
export function countFields(fields:StudioField[]):Counts {
  const c=emptyCounts();
  for(const field of fields){c.fields++;
    if(field.status==="EXCLUDED")c.excluded++;
    else if(field.status==="TRANSLATED")c.translated++;
    else { if(field.status==="MISSING")c.missing++;else c.outdated++;
      if(field.assigned)c.assigned++;else if(field.blocked)c.blocked++;else c.available++; }
  }
  return c;
}
export function belongsToTheme(resourceId:string,themeId:string):ThemeCategory|null {
  const id=parseThemeResourceId(resourceId);
  return id&&id.themeId===themeId?THEME_TYPES[id.resourceType]:null;
}
export function themeResourceName(gid:string,it:boolean):string {
  const id=parseThemeResourceId(gid);if(!id)return gid;
  if(id.resourceType==="OnlineStoreThemeLocaleContent")return it?"Testi e messaggi del tema":"Theme text and messages";
  if(id.resourceType==="OnlineStoreThemeSettingsDataSections")return it?"Sezioni globali":"Global sections";
  const val=id.resourceName.replace(/^collection\./,it?"Collezione · ":"Collection · ").replace(/^page\./,it?"Pagina · ":"Page · ").replace(/^product\./,it?"Prodotto · ":"Product · ").replace(/^index$/,it?"Homepage":"Home page").replace(/[-_]+/g," ");
  return val.charAt(0).toUpperCase()+val.slice(1);
}
export function themeFieldName(key:string):string {
  return key.split(":")[0]!.split(".").slice(-3).map(x=>x.replace(/[_-][A-Za-z0-9]{5,}$/,"").replace(/[_-]+/g," ")).join(" · ");
}

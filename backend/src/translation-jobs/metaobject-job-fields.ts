import { isRichTextJson, parseShopifyRichText } from '../translation-validation/shopify-rich-text.js';

// R4.8A.13D.2.2: opt in known editorial fields only, never references or
// workflow enums. Deliberately do not make all Metaobject fields translatable.
const editorial = new Set(['title','short_description','description','seo_title','seo_description']);
const textTypes = new Set(['TEXT','HTML','SINGLE_LINE_TEXT_FIELD','MULTI_LINE_TEXT_FIELD','RICH_TEXT_FIELD']);
export function metaobjectJobFieldEligible(field: {key?:string;type?:string;sourceValue?:string}) {
  const value=field.sourceValue, type=field.type?.toUpperCase();
  if (!field.key || !editorial.has(field.key) || !type || !textTypes.has(type) ||
      typeof value!=='string' || !value.trim() || value.length>25000 ||
      /^\s*(?:gid:\/\/|https?:\/\/|\[)/i.test(value)) return false;
  if (isRichTextJson(value,type)) return !!parseShopifyRichText(value);
  return !/^\s*\{/.test(value) && (type!=='RICH_TEXT_FIELD' || /^\s*</.test(value));
}

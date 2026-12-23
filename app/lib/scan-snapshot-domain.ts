const localeOk=(v:unknown):v is string=>typeof v==="string"&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(v)&&v!=="it";
const counts=["fields","translated","missing","outdated","excluded","assigned","available","blocked"] as const;
const categories=["ONLINE_STORE_THEME_JSON_TEMPLATE","ONLINE_STORE_THEME_SECTION_GROUP","ONLINE_STORE_THEME_LOCALE_CONTENT","ONLINE_STORE_THEME_SETTINGS_DATA_SECTIONS","ONLINE_STORE_THEME_SETTINGS_CATEGORY","ONLINE_STORE_THEME_APP_EMBED"];
const n=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const bounded=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length>0&&v.length<=max;
export function sanitizeScanSnapshot(kind:unknown,input:unknown){
  if(!input||typeof input!=="object")return null;
  const v=input as any;
  if(!localeOk(v.locale))return null;
  if(kind==="STORE"){
    if(!bounded(v.resourceType,70)||!/^[A-Z_]+$/.test(v.resourceType)||!(v.productId===null||typeof v.productId==="string"&&/^gid:\/\/shopify\/Product\/[1-9][0-9]*$/.test(v.productId)&&v.resourceType==="PRODUCT")||
      !v.summary||typeof v.summary!=="object"||!["resources","fields","missing","outdated"].every(k=>n(v.summary[k])))return null;
    const summary:Record<string,number>={};for(const k of ["resources","fields","actionableFields","emptySource","missing","translated","outdated","coverage"]){if(typeof v.summary[k]==="number"&&Number.isFinite(v.summary[k])&&v.summary[k]>=0)summary[k]=v.summary[k];}
    return {locale:v.locale,resourceType:v.resourceType,productId:v.productId,summary};
  }
  if(kind!=="THEME"||!bounded(v.themeId,80)||!/^gid:\/\/shopify\/OnlineStoreTheme\/[1-9][0-9]*$/.test(v.themeId)||!Array.isArray(v.rows)||v.rows.length>5000||!v.report||!Array.isArray(v.report.categories)||v.report.categories.length!==6)return null;
  const rows=[];const ids=new Set<string>();
  for(const r of v.rows){
    if(!r||!bounded(r.resourceId,300)||!r.resourceId.startsWith("gid://shopify/OnlineStoreTheme")||ids.has(r.resourceId)||!categories.includes(r.category)||!r.counts||!counts.every(k=>n(r.counts[k])))return null;
    const c=Object.fromEntries(counts.map(k=>[k,r.counts[k]]));
    const draft=r.draft&&bounded(r.draft.id,50)&&bounded(r.draft.status,40)&&typeof r.draft.archived==="boolean"?{id:r.draft.id,status:r.draft.status,archived:r.draft.archived}:null;
    rows.push({resourceId:r.resourceId,category:r.category,counts:c,draft});ids.add(r.resourceId);
  }
  const seen=new Set<string>();const reports=[];
  for(const c of v.report.categories){
    if(!c||!categories.includes(c.type)||seen.has(c.type)||typeof c.complete!=="boolean"||!["unknown","otherThemes","scanned","pages"].every(k=>n(c[k])))return null;
    seen.add(c.type);reports.push({type:c.type,complete:c.complete,unknown:c.unknown,otherThemes:c.otherThemes,scanned:c.scanned,pages:c.pages,...(typeof c.error==="string"?{error:c.error.slice(0,200)}:{})});
  }
  // Evidence can be refreshed explicitly; do not persist signatures or content.
  return {themeId:v.themeId,locale:v.locale,rows,report:{categories:reports,parentFields:n(v.report.parentFields)?v.report.parentFields:null,coverageEvidence:null}};
}

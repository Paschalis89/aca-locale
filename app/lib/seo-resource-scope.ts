import {normalizeProductId} from "./product-scan-scope.ts";
/** Exact one-resource scans only. Unknown GID/type pairs never fall back to a catalog. */
const kinds:Readonly<Record<string,string>>=Object.freeze({
 PRODUCT:"Product",COLLECTION:"Collection",ARTICLE:"Article",BLOG:"Blog",PAGE:"Page",
 METAOBJECT:"Metaobject",METAFIELD:"Metafield",MEDIA_IMAGE:"MediaImage",
});
export function isSeoScanResource(type:unknown,gid:unknown):gid is string{
 return typeof type==="string"&&Object.hasOwn(kinds,type)&&typeof gid==="string"&&
  new RegExp("^gid://shopify/"+kinds[type]+"/[1-9][0-9]{0,19}$").test(gid);
}
export type SeoScanTarget={gid:string;resourceType:string;locale:string;title:string};
export type SeoScanResult={persisted:true;scanScope:"RESOURCE";gid:string;resourceType:string;targetLocale:string;scannedAt:string;fields:Array<{key:string;type:string;sourceValue:string;translatedValue:string|null;status:"EMPTY_SOURCE"|"MISSING"|"OUTDATED"|"TRANSLATED"}>};
export function matchesSeoScan(target:SeoScanTarget,data:unknown):data is SeoScanResult{
 const r=data as SeoScanResult;
 return !!r&&r.persisted===true&&r.scanScope==="RESOURCE"&&r.gid===target.gid&&r.resourceType===target.resourceType&&r.targetLocale===target.locale&&typeof r.scannedAt==="string"&&Array.isArray(r.fields)&&r.fields.every(f=>f&&typeof f.key==="string"&&typeof f.type==="string"&&typeof f.sourceValue==="string"&&(f.translatedValue===null||typeof f.translatedValue==="string")&&["EMPTY_SOURCE","MISSING","OUTDATED","TRANSLATED"].includes(f.status));
}

export function normalizeScanResourceId(type:string,input:string,shop?:string):string|null{
 if(type==="PRODUCT")return normalizeProductId(input,shop);
 const value=input.trim();
 const gid=/^[1-9][0-9]{0,19}$/.test(value)&&Object.hasOwn(kinds,type)?`gid://shopify/${kinds[type]}/${value}`:value;
 return isSeoScanResource(type,gid)?gid:null;
}
export function scanAvailabilityKey(type:string,locale:string,gid:string|null){
 return new URLSearchParams({type,locale,...(gid?(type==="PRODUCT"?{product:gid}:{resource:gid}):{})}).toString();
}
export function exactScanSummary(result:SeoScanResult){
 const fields=result.fields.length,emptySource=result.fields.filter(f=>f.status==="EMPTY_SOURCE").length;
 const missing=result.fields.filter(f=>f.status==="MISSING").length,translated=result.fields.filter(f=>f.status==="TRANSLATED").length,outdated=result.fields.filter(f=>f.status==="OUTDATED").length;
 return {resources:1,fields,emptySource,missing,translated,outdated,actionableFields:fields-emptySource,coverage:fields>emptySource?Math.round(translated*100/(fields-emptySource)):0};
}

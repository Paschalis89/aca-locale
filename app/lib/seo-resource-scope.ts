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

import {Injectable} from '@nestjs/common';
import {ConfigService} from '@nestjs/config';
import {readPublicPage,safeAuditUrl} from './seo-audit-http.js';
import {analyzePage,unavailablePage,type PageAudit} from './seo-audit-domain.js';

export const MARKET_LIMIT=3;
export type ResourceAudit={gid:string;title:string;resourceType:string;checkedAt:string;pages:PageAudit[];reason:string|null;omitted:number};
export type AuditResource={gid:string;title:string;resourceType:string};
@Injectable()
export class SeoAuditSourceService{
 constructor(private readonly config:ConfigService){}
 async inspect(domain:string,locale:string,resource:AuditResource):Promise<ResourceAudit>{
  const base={...resource,checkedAt:new Date().toISOString(),pages:[] as PageAudit[],reason:null as string|null,omitted:0};
  const secret=this.config.get<string>('ACA_LOCALE_INTERNAL_SECRET')?.trim();
  if(!secret||this.config.get('ACA_LOCALE_WEB_INTERNAL_URL')!=='http://web:3000')return {...base,reason:'SHOPIFY_UNAVAILABLE'};
  try{
   const r=await fetch('http://web:3000/internal/shopify/seo-audit-links',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json','X-ACA-Locale-Internal-Secret':secret},
    body:JSON.stringify({shopifyDomain:domain,locale,gid:resource.gid}),signal:AbortSignal.timeout(10000)});
   if(!r.ok)return {...base,reason:'SHOPIFY_UNAVAILABLE'};
   const data=await r.json() as {links?:unknown;reason?:unknown};
   if(!Array.isArray(data.links)||data.links.length>500)return {...base,reason:'SHOPIFY_UNAVAILABLE'};
   const links=[...new Set(data.links.filter((x):x is string=>typeof x==='string'))];
   if(!links.length)return {...base,reason:typeof data.reason==='string'&&/^[A-Z_]{1,64}$/.test(data.reason)?data.reason:'MARKET_URL_UNAVAILABLE'};
   // Do not fetch a guessed URL or fall back to another locale. Limit parallel public reads.
   const pages=await Promise.all(links.slice(0,MARKET_LIMIT).map(async url=>{
    if(!safeAuditUrl(url))return unavailablePage('','UNSAFE_URL');
    try{return analyzePage(url,locale,await readPublicPage(url));}
    catch(e){const code=e instanceof Error?e.message:'';return unavailablePage(url,['UNSAFE_DNS','UNSAFE_URL','HTTP_TIMEOUT'].includes(code)?code:'HTTP_UNAVAILABLE');}
   }));
   return {...base,pages,omitted:Math.max(0,links.length-MARKET_LIMIT)};
  }catch{return {...base,reason:'SHOPIFY_UNAVAILABLE'};}
 }
}

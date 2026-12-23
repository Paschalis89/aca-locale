import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import { unauthenticated } from "../shopify.server";
import { resourceIdentity, resolveStorefrontPreview } from "../lib/resource-destinations";
import { query as resourceLinksQuery } from "./api.shopify.resource-links";

export async function action({request}:ActionFunctionArgs){
  const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
  if(request.method!=="POST")return reply({code:"METHOD"},405);
  const a=Buffer.from(process.env.ACA_LOCALE_INTERNAL_SECRET?.trim()??"");
  const b=Buffer.from(request.headers.get("x-aca-locale-internal-secret")?.trim()??"");
  if(!a.length||a.length!==b.length||!timingSafeEqual(a,b))return reply({code:"UNAUTHORIZED"},401);
  try{
    const v=await request.json();
    if(typeof v?.shopifyDomain!=="string"||! /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(v.shopifyDomain)||
      typeof v?.gid!=="string"||!resourceIdentity(v.gid)||resourceIdentity(v.gid)?.theme||
      typeof v?.locale!=="string"||! /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(v.locale)||v.locale.length>40)
      return reply({code:"INVALID_SCOPE"},400);
    const {admin,session}=await unauthenticated.admin(v.shopifyDomain);
    const withMarkets=!!session.scope?.split(",").some(s=>["read_markets","write_markets"].includes(s.trim()));
    const response=await admin.graphql(resourceLinksQuery,{variables:{id:v.gid,locale:v.locale,withMarkets}});
    const json=await response.json();
    if(("errors" in json&&json.errors)||!json?.data)return reply({code:"SHOPIFY_UNAVAILABLE"},502);
    const result=resolveStorefrontPreview(json.data,v.gid,v.locale);
    const primary=json.data.shopLocales?.find((l:{primary:boolean})=>l.primary)?.locale;
    const sourceUrls=primary&&primary!==v.locale?new Set(resolveStorefrontPreview(json.data,v.gid,primary).links.map(x=>x.url)):new Set<string>();
    const links=result.links.filter(x=>x.locale===v.locale&&!sourceUrls.has(x.url)).map(x=>x.url);
    const ambiguous=result.links.some(x=>x.locale===v.locale&&sourceUrls.has(x.url));
    // No original-locale fallback or inferred market URL.
    return reply({links,reason:!links.length&&ambiguous?"LOCALE_URL_AMBIGUOUS":result.reason});
  }catch{return reply({code:"SHOPIFY_UNAVAILABLE"},502);}
}

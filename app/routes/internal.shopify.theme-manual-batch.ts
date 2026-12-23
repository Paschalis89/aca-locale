import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import { unauthenticated } from "../shopify.server";
import { parseThemeResourceId } from "../lib/theme-resource-identity";
import { excludedReason } from "../lib/theme-studio-domain";

export async function action({request}:ActionFunctionArgs){
  const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
  if(request.method!=="POST")return reply({code:"METHOD"},405);
  const a=Buffer.from(process.env.ACA_LOCALE_INTERNAL_SECRET?.trim()??"");
  const b=Buffer.from(request.headers.get("x-aca-locale-internal-secret")?.trim()??"");
  if(!a.length||a.length!==b.length||!timingSafeEqual(a,b))return reply({code:"UNAUTHORIZED"},401);
  try{
    const v=await request.json();
    if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(v?.shopifyDomain??"")||
      typeof v?.themeId!=="string"||!/^[1-9][0-9]{0,19}$/.test(v.themeId)||
      v.sourceLocale!=="it"||v.targetLocale!=="en"||typeof v.resourceGid!=="string"||
      parseThemeResourceId(v.resourceGid)?.themeId!==v.themeId||
      !Array.isArray(v.plan)||!v.plan.length||v.plan.length>1000||
      v.plan.some((f:any)=>!f||typeof f.key!=="string"||!f.key||f.key.length>300||typeof f.digest!=="string"||!f.digest||f.digest.length>256)||
      new Set(v.plan.map((f:any)=>f.key)).size!==v.plan.length)return reply({code:"INVALID_SCOPE"},400);
    const {admin}=await unauthenticated.admin(v.shopifyDomain);
    const gid="gid://shopify/OnlineStoreTheme/"+v.themeId;
    const response=await admin.graphql(`#graphql
      query AcaThemeManualBatchVerify($id:ID!,$resourceId:ID!,$locale:String!){
        theme(id:$id){id}
        translatableResource(resourceId:$resourceId){resourceId translatableContent{key value locale type digest}
          translations(locale:$locale){key value locale outdated market{id}}}
      }`,{variables:{id:gid,resourceId:v.resourceGid,locale:v.targetLocale}});
    const json=await response.json() as any;
    const resource=json?.data?.translatableResource;
    if(json?.errors?.length||json?.data?.theme?.id!==gid||resource?.resourceId!==v.resourceGid||
      !Array.isArray(resource.translatableContent)||!Array.isArray(resource.translations))return reply({code:"SHOPIFY_UNAVAILABLE"},502);
    const fields=[];
    for(const entry of v.plan){
      const matches=resource.translatableContent.filter((f:any)=>f.key===entry.key);
      const f=matches[0];
      const targets=resource.translations.filter((t:any)=>t.key===entry.key&&!t.market?.id);
      if(matches.length!==1||!f||excludedReason(f)||f.digest!==entry.digest)return reply({code:"SOURCE_CHANGED"},409);
      if(targets.length>1||targets.some((t:any)=>t.locale!==v.targetLocale||typeof t.value!=="string"||typeof t.outdated!=="boolean"||(t.value.trim()&&!t.outdated)))
        return reply({code:"TARGET_CHANGED"},409);
      fields.push({key:f.key,digest:f.digest,sourceValue:f.value,contentType:/<\/?[a-z][^>]*>/i.test(f.value)?"HTML":"TEXT"});
    }
    return reply({fields});
  }catch{return reply({code:"SHOPIFY_UNAVAILABLE"},502);}
}

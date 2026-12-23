import type {ActionFunctionArgs} from "react-router";
import {authenticate} from "../shopify.server";
import {fetchSingleTranslationResource} from "../lib/shopify-translation-scanner.server";
import {isSeoScanResource} from "../lib/seo-resource-scope";
export async function action({request}:ActionFunctionArgs){
 const headers={"Cache-Control":"private, no-store"};
 if(request.method!=="POST")return Response.json({message:"Method not allowed."},{status:405,headers});
 const authorization=request.headers.get("authorization");
 if(!authorization)return Response.json({message:"Missing Shopify ID token."},{status:401,headers});
 const {admin}=await authenticate.admin(request);
 const body=await request.json().catch(()=>null);
 const {gid,resourceType,locale}=body??{};
 if(!isSeoScanResource(resourceType,gid)||typeof locale!=="string"||locale.length>40||!/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(locale))
  return Response.json({message:"Invalid exact resource scope."},{status:400,headers});
 try{
  const localeResponse=await admin.graphql(`#graphql
    query AcaSeoScanLocales { shopLocales { locale primary } }
  `);
  const localeData=await localeResponse.json() as any;
  const locales=localeData?.data?.shopLocales;
  if(localeData?.errors||!Array.isArray(locales)||!locales.some((l:any)=>l.locale===locale&&l.primary===false))
   return Response.json({message:"Target locale is not configured in Shopify."},{status:422,headers});
  const resource=await fetchSingleTranslationResource(admin,gid,locale);
  const content=resource.translatableContent,translations=resource.translations;
  if(content.length===0||content.length>2000||new Set(content.map((f:any)=>f.key)).size!==content.length||
    !content.every((f:any)=>f&&typeof f.key==="string"&&f.key&&typeof f.locale==="string"&&locales.some((l:any)=>l.locale===f.locale&&l.primary===true)&&typeof f.digest==="string"&&f.digest&&typeof f.type==="string"&&typeof f.value==="string"))
   return Response.json({message:"Resource content unavailable or invalid; nothing synchronized."},{status:422,headers});
  if(!Array.isArray(translations)||!translations.every((f:any)=>f&&typeof f.key==="string"&&f.locale===locale&&typeof f.value==="string"&&typeof f.outdated==="boolean")||
    new Set(translations.filter((f:any)=>!f.market).map((f:any)=>f.key)).size!==translations.filter((f:any)=>!f.market).length)
   return Response.json({message:"Invalid translation snapshot; nothing synchronized."},{status:422,headers});
  // Send only one verified GID; no global snapshot is replaced.
  const base=process.env.ACA_LOCALE_BACKEND_URL??"http://127.0.0.1:3001";
  const persisted=await fetch(base+"/api/v1/translations/scanner/sync",{method:"POST",headers:{authorization,"Content-Type":"application/json"},body:JSON.stringify({
    resourceType,targetLocale:locale,completeScan:false,scopedResourceId:gid,resources:[{resourceId:gid,content,translations}]
  })});
  if(!persisted.ok)return Response.json({message:"Exact resource scan could not be saved."},{status:persisted.status,headers});
  const fields=content.map((f:any)=>{
   const translated=f.value.trim()?translations.find((t:any)=>t.key===f.key&&t.locale===locale&&!t.market):null;
   return {key:f.key,type:f.type,sourceValue:f.value,translatedValue:translated?.value??null,status:!f.value.trim()?"EMPTY_SOURCE":!translated?"MISSING":translated.outdated?"OUTDATED":"TRANSLATED"};
  });
  return Response.json({persisted:true,scanScope:"RESOURCE",gid,resourceType,targetLocale:locale,scannedAt:new Date().toISOString(),fields},{headers});
 }catch{return Response.json({message:"Exact resource not available or scan failed. No full scan was started."},{status:502,headers});}
}

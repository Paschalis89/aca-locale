import { createHash, createHmac } from "node:crypto";

type Graphql = (query:string, options:{variables:Record<string,string>})=>Promise<{json():Promise<unknown>}>;
export async function attestDiscardedReopen(graphql:Graphql,shop:string,input:{
  kind:"STANDARD"|"THEME";workId:string;field:string;gid:string;key:string;digest:string;sourceValue:string;
  sourceLocale:string;targetLocale:string;revision:string|null;themeId?:string;allowDigestRefresh?:boolean;allowSourceRefresh?:boolean;sourceType?:string;onFailure?:(code:string)=>void;
}) {
  if(!input.sourceValue||!input.digest||!input.gid||!input.key||!input.sourceLocale||!input.targetLocale)return null;
  const query=input.kind==="THEME"?`#graphql
    query AcaThemeReopenSource($id: ID!, $locale: String!, $themeId: ID!) {
      theme(id:$themeId) { id }
      translatableResource(resourceId:$id) { resourceId translatableContent { key value locale type digest } translations(locale:$locale) { key value locale outdated market { id } } }
    }`:`#graphql
    query AcaStoreReopenSource($id: ID!, $locale: String!) {
      translatableResource(resourceId:$id) { resourceId translatableContent { key value locale type digest } translations(locale:$locale) { key value locale outdated market { id } } }
    }`;
  const themeGid=input.kind==="THEME"?"gid://shopify/OnlineStoreTheme/"+input.themeId:null;
  const response=await graphql(query,{variables:{id:input.gid,locale:input.targetLocale,...(themeGid?{themeId:themeGid}:{})}});
  const body=await response.json() as any;
  const resource=body?.data?.translatableResource;
  if(body?.errors?.length||resource?.resourceId!==input.gid||(themeGid&&body.data?.theme?.id!==themeGid)||!Array.isArray(resource.translatableContent)||!Array.isArray(resource.translations))return null;
  const sources=resource.translatableContent.filter((f:any)=>f.key===input.key);
  if(sources.length===0){input.onFailure?.("FIELD_MISSING");return null;}
  const source=sources[0];
  if(sources.length!==1||(!input.allowDigestRefresh&&source.digest!==input.digest)||typeof source.digest!=="string"||!source.digest||(!input.allowSourceRefresh&&source.value!==input.sourceValue)||typeof source.value!=="string"||!source.value.trim()||source.value.length>25000||source.locale!==input.sourceLocale||source.type==="URI"||(input.sourceType&&source.type!==input.sourceType)||(input.kind==="THEME"&&!["SINGLE_LINE_TEXT_FIELD","MULTI_LINE_TEXT_FIELD","RICH_TEXT_FIELD"].includes(source.type)))return null;
  if(input.kind==="THEME"&&(source.digest.length>256||source.key.length>300||
    /^\s*(?:shopify:\/\/|https?:\/\/|gid:\/\/|mailto:|tel:)/i.test(source.value)||
    /<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(source.value)||/\{[%{][\s\S]*?[%}]\}/.test(source.value)||
    /^\s*[\[{]/.test(source.value)&&/"(?:type|children|blocks)"\s*:/.test(source.value)))return null;
  if(source.value!==input.sourceValue&&(/<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(source.value)||/\{[%{][\s\S]*?[%}]\}/.test(source.value)))return null;
  if(input.allowSourceRefresh&&source.value!==input.sourceValue&&source.digest===input.digest)return null;
  const matching=resource.translations.filter((t:any)=>t.key===input.key&&!t.market?.id);
  if(matching.some((t:any)=>t.locale!==input.targetLocale))return null;
  const targets=matching;
  if(targets.length>1||targets.some((t:any)=>typeof t.value!=="string"||typeof t.outdated!=="boolean"))return null;
  const target=targets[0];
  const proof={kind:input.kind,workId:input.workId,field:input.field,gid:input.gid,key:input.key,digest:source.digest,...(source.digest!==input.digest?{originalDigest:input.digest}:{}),sourceValue:source.value,...(source.value!==input.sourceValue?{originalSourceValue:input.sourceValue}:{}),
    sourceLocale:input.sourceLocale,targetLocale:input.targetLocale,targetDigest:target?createHash("sha256").update(target.value).digest("hex"):null,
    targetOutdated:target?.outdated===true,revision:input.revision};
  const secret=process.env.SHOPIFY_API_SECRET;
  if(!secret)throw new Error("Missing gateway signing key.");
  const timestamp=String(Date.now());
  const signature=createHmac("sha256",secret).update(`reopen-discarded\n${timestamp}\n${shop}\n${JSON.stringify(proof)}`).digest("hex");
  return {proof,headers:{"X-ACA-Reopen-Timestamp":timestamp,"X-ACA-Reopen-Signature":signature}};
}

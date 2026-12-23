import {createHash,createHmac} from "node:crypto";
import {excludedReason} from "./theme-studio-domain";
import {parseThemeResourceId} from "./theme-resource-identity";

export type RecoveryCandidate={key:string;digest:string;value:string;type:string;targetDigest:string|null;targetOutdated:boolean;targetValue:string|null;eligible:boolean;reason:string|null};
export type RecoveryProof={action:"RELINK"|"ARCHIVE_FIELD";draftId:string;gid:string;themeId:string;locale:string;sourceLocale:string;oldKey:string;oldDigest:string;revision:string|null;missing:true;candidate?:{key:string;digest:string;value:string;type:string;targetDigest:string|null;targetOutdated:boolean}};
type Field={key:string;digest:string;sourceValue:string;translatedValue:string;reviewRevision?:string;itemStatus:string};
type Draft={id:string;resourceGid:string;themeId:string;targetLocale:string;sourceLocale:string;selectedFields:Field[]};
type Graphql=(query:string,options:{variables:Record<string,string>})=>Promise<{json():Promise<unknown>}>;
export async function inspectMissingThemeField(graphql:Graphql,draft:Draft,field:Field,search="",selectedKey?:string){
  const identity=parseThemeResourceId(draft.resourceGid);
  if(!identity||identity.themeId!==draft.themeId||draft.sourceLocale!=="it")return {code:"RESOURCE_CHANGED" as const};
  const response=await graphql(`#graphql
    query AcaThemeRecoverySource($id:ID!,$themeId:ID!,$locale:String!){
      theme(id:$themeId){id}
      translatableResource(resourceId:$id){resourceId translatableContent{key value locale type digest}
        translations(locale:$locale){key value locale outdated market{id}}}
    }`,{variables:{id:draft.resourceGid,themeId:"gid://shopify/OnlineStoreTheme/"+draft.themeId,locale:draft.targetLocale}});
  const body=await response.json() as any;
  const r=body?.data?.translatableResource;
  if(body?.errors?.length||!r||body?.data?.theme?.id!=="gid://shopify/OnlineStoreTheme/"+draft.themeId||r.resourceId!==draft.resourceGid||
    !Array.isArray(r.translatableContent)||!Array.isArray(r.translations)||r.translatableContent.some((s:any)=>!s||typeof s.key!=="string")||
    r.translations.some((t:any)=>!t||typeof t.key!=="string"||(t.market!==null&&t.market!==undefined&&typeof t.market.id!=="string")))return {code:"SOURCE_UNAVAILABLE" as const};
  if(r.translatableContent.some((s:any)=>s.key===field.key))return {code:"FIELD_PRESENT" as const};
  const counts=new Map<string,number>();for(const s of r.translatableContent)counts.set(s.key,(counts.get(s.key)??0)+1);
  const assigned=new Set(draft.selectedFields.map(f=>f.key));
  const q=search.trim().toLocaleLowerCase();
  const candidates:RecoveryCandidate[]=[];
  for(const s of r.translatableContent){
    if(excludedReason(s)||counts.get(s.key)!==1||s.key===field.key)continue;
    if(selectedKey?s.key!==selectedKey:q&&!([s.key,s.value].join(" ").toLocaleLowerCase().includes(q)))continue;
    const targets=r.translations.filter((t:any)=>t.key===s.key&&!t.market);
    const target=targets[0];
    const ambiguous=targets.length>1||targets.some((t:any)=>typeof t.value!=="string"||typeof t.outdated!=="boolean"||t.locale!==draft.targetLocale);
    const conflict=!ambiguous&&target&&!target.outdated&&target.value.trim()&&target.value!==field.translatedValue;
    const reason=assigned.has(s.key)?"ALREADY_ASSIGNED":ambiguous?"TARGET_UNAVAILABLE":conflict?"EXISTING_TRANSLATION":null;
    candidates.push({key:s.key,digest:s.digest,value:s.value,type:s.type,targetDigest:!ambiguous&&target?createHash("sha256").update(target.value).digest("hex"):null,targetOutdated:target?.outdated===true,targetValue:!ambiguous&&target?target.value:null,eligible:!reason,reason});
  }
  const score=(c:RecoveryCandidate)=>Number(c.key.split(":")[0]===field.key.split(":")[0])*8+Number(c.value===field.sourceValue)*4+Number(c.eligible);
  candidates.sort((a,b)=>score(b)-score(a)||a.key.localeCompare(b.key));
  return {code:"FIELD_MISSING" as const,checkedAt:new Date().toISOString(),total:candidates.length,candidates:candidates.slice(0,40)};
}
export function signThemeRecovery(shop:string,draft:Draft,field:Field,action:RecoveryProof["action"],candidate?:RecoveryCandidate){
  const secret=process.env.SHOPIFY_API_SECRET;
  if(!secret)throw new Error("Missing gateway signing key.");
  if(action==="RELINK"&&!candidate?.eligible)throw new Error("Ineligible recovery target.");
  const proof:RecoveryProof={action,draftId:draft.id,gid:draft.resourceGid,themeId:draft.themeId,locale:draft.targetLocale,sourceLocale:draft.sourceLocale,oldKey:field.key,oldDigest:field.digest,revision:field.reviewRevision??null,missing:true,
    ...(candidate?{candidate:{key:candidate.key,digest:candidate.digest,value:candidate.value,type:candidate.type,targetDigest:candidate.targetDigest,targetOutdated:candidate.targetOutdated}}:{})};
  const timestamp=String(Date.now()),signature=createHmac("sha256",secret).update(`theme-recovery\n${timestamp}\n${shop}\n${JSON.stringify(proof)}`).digest("hex");
  return {proof,headers:{"X-ACA-Reopen-Timestamp":timestamp,"X-ACA-Reopen-Signature":signature}};
}

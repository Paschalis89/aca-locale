// Deterministic editorial heuristics: never claim search volume, ranking or actual cannibalization.
export const KEYWORD_ROLES=['PRIMARY','SECONDARY','VARIANT','LONG_TAIL'] as const;
export const SEARCH_INTENTS=['INFORMATIONAL','COMMERCIAL','TRANSACTIONAL','NAVIGATIONAL'] as const;
export const PRIORITIES=['HIGH','MEDIUM','LOW'] as const;
export type Keyword={phrase:string;role:typeof KEYWORD_ROLES[number];intent:typeof SEARCH_INTENTS[number]};
export type StrategyField={key:string;source:string;target:string|null;status:string;digest:string};
export type StrategyResource={id:string;gid:string;type:string;title:string;fields:StrategyField[]};
export type StrategyScope={locale:string;country:string;marketId:string};
export const RESOURCE_TYPES=['PRODUCT','COLLECTION','PAGE','ARTICLE','BLOG','METAOBJECT'];
export const MAX_RESOURCES=10;
export const SAMPLE_LIMIT=500;
export const RUN_WINDOW=120000;
export const allowedId=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value);
export const cleanText=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim().length>0&&[...value].length<=max&&!/[<>\u0000-\u001f]|\{[{%]|[}%]\}/.test(value);
export const normalizeKeyword=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
export function parseScope(value: unknown):StrategyScope {
 const v=value as Partial<StrategyScope>|null;
 if(!v||typeof v.locale!=='string'||v.locale.length>40||!/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(v.locale)||typeof v.country!=='string'||!/^[A-Z]{2}$/.test(v.country)||v.country==='ZZ'||!new Intl.DisplayNames('en',{type:'region',fallback:'none'}).of(v.country)||typeof v.marketId!=='string'||(v.marketId!==''&&!allowedId(v.marketId)))throw Error('KEYWORD_INVALID_SCOPE');
 return {locale:v.locale,country:v.country,marketId:v.marketId};
}
export function parseKeywords(value:unknown,allowEmpty=false):Keyword[]{
 if(!Array.isArray(value)||value.length>12||(!allowEmpty&&!value.length))throw Error('KEYWORD_INVALID_MAPPING');
 const result:Keyword[]=[],seen=new Set<string>();
 for(const v of value){
  if(!v||!cleanText(v.phrase,120)||!KEYWORD_ROLES.includes(v.role)||!SEARCH_INTENTS.includes(v.intent))throw Error('KEYWORD_INVALID_MAPPING');
  const phrase=v.phrase.trim().replace(/\s+/gu,' '),key=normalizeKeyword(phrase);
  if(seen.has(key)||!/[\p{L}\p{N}]/u.test(key))throw Error('KEYWORD_DUPLICATE_OR_EMPTY');
  seen.add(key);result.push({phrase,role:v.role,intent:v.intent});
 }
 if(result.length&&result.filter(x=>x.role==='PRIMARY').length!==1)throw Error('KEYWORD_ONE_PRIMARY_REQUIRED');
 return result;
}
export function parseSelection(value:unknown):string[]{
 if(!Array.isArray(value)||value.length<1||value.length>MAX_RESOURCES||!value.every(allowedId)||new Set(value).size!==value.length)throw Error('KEYWORD_INVALID_SELECTION');
 return [...value].sort();
}
export function parseStrategyReply(text:string,ids:string[]){
 if(text.length>50000)throw Error('KEYWORD_INVALID_RESPONSE');
 const r=JSON.parse(text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
 if(!r||!Array.isArray(r.resources)||r.resources.length!==ids.length||!Array.isArray(r.clusters)||r.clusters.length>8||!Array.isArray(r.gaps)||r.gaps.length>8)throw Error('KEYWORD_INVALID_RESPONSE');
 const used=new Set<string>();
 const resources:{resourceId:string;priority:typeof PRIORITIES[number];reason:string;action:string;keywords:Keyword[]}[]=r.resources.map((v:any)=>{
  if(!v||!ids.includes(v.resourceId)||used.has(v.resourceId)||!PRIORITIES.includes(v.priority)||!cleanText(v.reason,480)||!cleanText(v.action,480))throw Error('KEYWORD_INVALID_RESPONSE');
  used.add(v.resourceId);
  return {resourceId:v.resourceId as string,priority:v.priority as typeof PRIORITIES[number],reason:v.reason.trim() as string,action:v.action.trim() as string,keywords:parseKeywords(v.keywords)};
 });
 const clusters:{name:string;reason:string;resourceIds:string[]}[]=r.clusters.map((v:any)=>{
  if(!v||!cleanText(v.name,120)||!cleanText(v.reason,400)||!Array.isArray(v.resourceIds)||v.resourceIds.length===0||v.resourceIds.length>ids.length||!v.resourceIds.every((id:unknown)=>typeof id==='string'&&ids.includes(id))||new Set(v.resourceIds).size!==v.resourceIds.length)throw Error('KEYWORD_INVALID_RESPONSE');
  return {name:v.name.trim() as string,reason:v.reason.trim() as string,resourceIds:v.resourceIds as string[]};
 });
 const gaps:{topic:string;reason:string;priority:typeof PRIORITIES[number]}[]=r.gaps.map((v:any)=>{
  if(!v||!cleanText(v.topic,160)||!cleanText(v.reason,400)||!PRIORITIES.includes(v.priority))throw Error('KEYWORD_INVALID_RESPONSE');
  return {topic:v.topic.trim() as string,reason:v.reason.trim() as string,priority:v.priority as typeof PRIORITIES[number]};
 });
 return {resources,clusters,gaps};
}
// Match literal phrases, ignoring case and whitespace. For scripts commonly written
// without word spaces use substring matching; never infer semantic equivalents.
export function occurrences(value:string,phrase:string){
 const text=normalizeKeyword(value),needle=normalizeKeyword(phrase);
 if(!needle)return 0;
 const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(needle);
 const chars=String.raw`[\p{L}\p{N}\p{M}]`;
 const escaped=needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const regex=new RegExp(cjk?escaped:`(?<!${chars})${escaped}(?!${chars})`,'gu');
 return [...text.matchAll(regex)].length;
}
export function keywordCoverage(resource:StrategyResource,keywords:Keyword[]){
 const current=resource.fields.filter(f=>f.status==='TRANSLATED'&&f.target?.trim());
 return keywords.map(k=>{
  const counts=current.map(f=>({key:f.key,count:occurrences(f.target!,k.phrase)}));
  return {...k,fields:counts.filter(f=>f.count>0).map(f=>f.key),occurrences:counts.reduce((sum,f)=>sum+f.count,0),checkedFields:current.length,potentialRepetition:counts.some(f=>f.count>=3)};
 });
}
export function primaryOverlaps(mappings:{resourceId:string;keywords:Keyword[]}[]){
 const byPhrase=new Map<string,{phrase:string;resourceIds:string[]}>();
 for(const m of mappings){const k=m.keywords.find(k=>k.role==='PRIMARY');if(!k)continue;const key=normalizeKeyword(k.phrase);
  const x=byPhrase.get(key)??{phrase:k.phrase,resourceIds:[]};if(!x.resourceIds.includes(m.resourceId))x.resourceIds.push(m.resourceId);byPhrase.set(key,x);
 }
 return [...byPhrase.values()].filter(x=>x.resourceIds.length>1);
}

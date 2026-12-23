import {seoFingerprint, plainSeoText} from './seo-advisor-domain.js';
import {cleanText,parseKeywords,occurrences} from './seo-keyword-domain.js';

export const SAMPLE_LIMIT=100, TASK_LIMIT=100, AI_LIMIT=16, OUTPUT_LIMIT=3200, LEASE_MS=180000;
export const STAGE='SEO_INTELLIGENCE' as const;
export const FREQUENCIES=['MANUAL','DAILY','WEEKLY','MONTHLY'] as const;
export const MODES=['PRE_LAUNCH','POST_LAUNCH'] as const;
export const TASK_STATES=['TODO','IN_PROGRESS','DONE','VERIFIED','DISMISSED'] as const;
export const PRIORITIES=['HIGH','MEDIUM','LOW'] as const;
export type Priority=typeof PRIORITIES[number];
export type Mode=typeof MODES[number];
export type Frequency=typeof FREQUENCIES[number];
export type TaskState=typeof TASK_STATES[number];
export type Kind='TRANSLATION'|'SCAN'|'VALIDATION'|'METADATA'|'KEYWORD_MAPPING'|'KEYWORD_COVERAGE'|'KEYWORD_OVERLAP'|'METADATA_DUPLICATE'|'AUDIT'|'GSC_CTR'|'GSC_POSITION';
export type ResourceRef={resourceId:string;gid:string;resourceType:string;title:string};
export type Finding=ResourceRef & {evidenceKey:string;kind:Kind;fieldKey:string;priority:Priority;evidence:Record<string,unknown>;action:string;reason:string;impact:'HIGH'|'MEDIUM'|'LOW'};
export const bounded=(v:string,max:number)=>v.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,max);
export function finding(r:ResourceRef,kind:Kind,fieldKey:string,priority:Priority,evidence:Record<string,unknown>,action:string,reason:string):Finding {
 return {...r,kind,fieldKey,priority,evidence,action,reason,impact:priority,evidenceKey:seoFingerprint([r.resourceId,kind,fieldKey])};
}
export function rankFindings(rows:Finding[]){
 const rank={HIGH:0,MEDIUM:1,LOW:2};
 return [...rows].sort((a,b)=>rank[a.priority]-rank[b.priority]||a.title.localeCompare(b.title)||a.evidenceKey.localeCompare(b.evidenceKey));
}
export function chooseAiFindings(rows:Finding[]){
 // Round-robin categories, then remaining priorities: heterogeneous evidence, bounded request.
 const groups=new Map<Kind,Finding[]>();
 for(const f of rankFindings(rows)){const g=groups.get(f.kind)??[];g.push(f);groups.set(f.kind,g);}
 const result:Finding[]=[];
 while(result.length<AI_LIMIT&&[...groups.values()].some(g=>g.length))for(const g of groups.values()){if(g.length&&result.length<AI_LIMIT)result.push(g.shift()!);}
 return result;
}
export function parsePolicy(body:any){
 if(!body||!MODES.includes(body.mode)||!FREQUENCIES.includes(body.frequency)||typeof body.useGsc!=='boolean'||typeof body.enabled!=='boolean'||!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<0||
  !Number.isSafeInteger(body.monthlyCapCents)||body.monthlyCapCents<0||body.monthlyCapCents>100000||
  (body.mode==='PRE_LAUNCH'&&body.useGsc)|| (body.enabled&&(body.frequency==='MANUAL'||body.monthlyCapCents===0||body.confirmProviderUsage!==true)))throw Error('SEO_INTELLIGENCE_INVALID_POLICY');
 return {mode:body.mode as Mode,frequency:body.frequency as Frequency,useGsc:body.useGsc as boolean,enabled:body.enabled as boolean,monthlyCapCents:body.monthlyCapCents as number,expectedVersion:body.expectedVersion as number};
}
export function nextRun(frequency:Frequency,now=new Date()){
 if(frequency==='MANUAL')return null;
 return new Date(now.getTime()+({DAILY:1,WEEKLY:7,MONTHLY:30}[frequency])*86400000);
}
export function parseTaskChange(body:any){
 if(!body||!TASK_STATES.includes(body.status)||!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1||typeof body.note!=='string'||body.note.length>800||/[\u0000-\u001f]/.test(body.note)||(['VERIFIED','DISMISSED'].includes(body.status)&&!body.note.trim()))throw Error('SEO_INTELLIGENCE_INVALID_TASK');
 return {status:body.status as TaskState,expectedVersion:body.expectedVersion as number,note:body.note.trim()};
}
export function parseAdvisorReply(raw:string,allowed:Finding[]){
 if(raw.length>30000)throw Error('SEO_INTELLIGENCE_INVALID_RESPONSE');
 const x=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
 if(!x||!cleanText(x.summary,1400)||!Array.isArray(x.recommendations)||x.recommendations.length>allowed.length)throw Error('SEO_INTELLIGENCE_INVALID_RESPONSE');
 const keys=new Set(allowed.map(f=>f.evidenceKey)),seen=new Set<string>();
 const recommendations:{evidenceKey:string;priority:Priority;reason:string;action:string;impact:Priority}[]=x.recommendations.map((v:any)=>{
  if(!v||!keys.has(v.evidenceKey)||seen.has(v.evidenceKey)||!PRIORITIES.includes(v.priority)||!PRIORITIES.includes(v.impact)||!cleanText(v.reason,480)||!cleanText(v.action,480))throw Error('SEO_INTELLIGENCE_INVALID_RESPONSE');
  seen.add(v.evidenceKey);
  return {evidenceKey:v.evidenceKey,priority:allowed.find(f=>f.evidenceKey===v.evidenceKey)?.priority==='HIGH'?'HIGH':v.priority,reason:v.reason.trim(),action:v.action.trim(),impact:v.impact};
 });
 return {summary:x.summary.trim() as string,recommendations};
}
export const exactRates=(v:any):v is {inputPerMillionUsd:number;outputPerMillionUsd:number}=>!!v&&typeof v.inputPerMillionUsd==='number'&&Number.isFinite(v.inputPerMillionUsd)&&v.inputPerMillionUsd>=0&&typeof v.outputPerMillionUsd==='number'&&Number.isFinite(v.outputPerMillionUsd)&&v.outputPerMillionUsd>=0;
export function reserveEstimate(prompt:string,system:string,rate:{inputPerMillionUsd:number;outputPerMillionUsd:number}){
 // Planning reserve, not a provider quote. Conservative byte proxy + protocol overhead.
 const input=Buffer.byteLength(prompt,'utf8')+Buffer.byteLength(system,'utf8')+2048;
 const estimate=Math.ceil(input*rate.inputPerMillionUsd+OUTPUT_LIMIT*rate.outputPerMillionUsd);
 if(!Number.isSafeInteger(estimate)||estimate<0||estimate>2147483647)throw Error('SEO_INTELLIGENCE_PRICING_REQUIRED');
 return estimate;
}
export function readiness(checked:number,passed:number){return checked>0?Math.round(passed/checked*100):null;}
export function boundedText(v:string|null|undefined,max=480){
 return typeof v==='string'&&plainSeoText(v,2400)&&!/^\s*(?:gid:\/\/|https?:\/\/|[\[{])/.test(v)?bounded(v,max):null;
}
export function keywordEvidence(r:ResourceRef,keywordsRaw:unknown,values:string[],sourceLanguage:boolean){
 const keywords=parseKeywords(keywordsRaw??[],true);
 if(!keywords.length)return sourceLanguage?null:finding(r,'KEYWORD_MAPPING','', 'MEDIUM',{approvedKeywords:0},'Definisci il mapping nel paese e nella lingua selezionati.','Non risultano keyword approvate per questa risorsa nel contesto scelto.');
 const primary=keywords.find(k=>k.role==='PRIMARY')!;
 return values.length&&!values.some(v=>occurrences(v,primary.phrase)>0)?finding(r,'KEYWORD_COVERAGE','','LOW',{primary:primary.phrase,checkedFields:values.length},'Valuta l’utilizzo naturale della keyword nei contenuti, senza forzature.','La keyword principale non compare letteralmente nei testi correnti esaminati.'):null;
}

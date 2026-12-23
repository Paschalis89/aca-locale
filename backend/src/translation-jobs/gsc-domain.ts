import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
export const GSC_SCOPE='https://www.googleapis.com/auth/webmasters.readonly';
export const ROW_LIMIT=500;
export const MAX_PERIOD=90;
export const LEASE_MS=5*60_000;
export type Metrics={clicks:number;impressions:number;ctr:number;position:number};
export type GscRow=Metrics&{keys:string[]};
export type GscFilters={start:string;end:string;country:string;device:string;page:string;query:string};
export type GscReportData={total:Metrics|null;previous:Metrics|null;previousStart:string;previousEnd:string;trend:{day:string;metrics:Metrics|null}[];queries:GscRow[];pages:GscRow[];countries:GscRow[];devices:GscRow[];pairs:GscRow[];truncated:string[];sitemaps:{path:string;lastSubmitted:string|null;lastDownloaded:string|null;errors:string;warnings:string;pending:boolean}[]|null};
export const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
export const nonce=()=>randomBytes(32).toString('base64url');
export const pkce=(v:string)=>createHash('sha256').update(v).digest('base64url');
export function tokenKey(value:string|undefined){
 if(!value||!/^[A-Za-z0-9+/]{43}=$/.test(value))return null;
 const b=Buffer.from(value,'base64');return b.length===32?b:null;
}
export function seal(key:Buffer,shopId:string,value:string){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from('aca-gsc-v1:'+shopId));
 const encrypted=Buffer.concat([c.update(value,'utf8'),c.final()]);
 return [iv,c.getAuthTag(),encrypted].map(b=>b.toString('base64url')).join('.');
}
export function unseal(key:Buffer,shopId:string,value:string){
 const p=value.split('.');if(p.length!==3)throw Error('GSC_CREDENTIALS_INVALID');
 try{const [iv,tag,data]=p.map(s=>Buffer.from(s,'base64url'));const d=createDecipheriv('aes-256-gcm',key,iv);d.setAAD(Buffer.from('aca-gsc-v1:'+shopId));d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8');}catch{throw Error('GSC_CREDENTIALS_INVALID');}
}
export const todayPacific=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function addDays(day:string,n:number){return new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export const daysBetween=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
export const validDay=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
export const defaultFilters=():GscFilters=>{const end=addDays(todayPacific(),-3);return {start:addDays(end,-27),end,country:'',device:'',page:'',query:''};};
export const hostBase=(host:string|null|undefined)=>(host??'').trim().toLowerCase().replace(/^www\./,'');
export function validHost(host:string){return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(host);}
export function allowedProperty(property:unknown,host:string){
 if(typeof property!=='string'||!validHost(host))return false;
 return property==='sc-domain:'+host||property==='https://'+host+'/'||property==='https://www.'+host+'/';
}
export function validPage(value:unknown,host:string,property:string):value is string{
 if(typeof value!=='string'||value.length>2048)return false;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&(u.hostname===host||u.hostname==='www.'+host)&&(!property.startsWith('https://')||value.startsWith(property));}catch{return false;}
}
const esc=(v:string)=>v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function parseFilters(input:any,host:string,property:string):GscFilters{
 const f=input??defaultFilters();
 if(!validDay(f.start)||!validDay(f.end)||daysBetween(f.start,f.end)<1||daysBetween(f.start,f.end)>MAX_PERIOD||f.start<addDays(todayPacific(),-480)||f.end>=todayPacific())throw Error('GSC_INVALID_PERIOD');
 if(typeof f.country!=='string'||f.country&&!/^[a-z]{3}$/.test(f.country)||typeof f.device!=='string'||!['','DESKTOP','MOBILE','TABLET'].includes(f.device)||typeof f.page!=='string'||f.page&&!validPage(f.page,host,property)||typeof f.query!=='string'||f.query.length>200||/[\u0000-\u001f]/.test(f.query))throw Error('GSC_INVALID_FILTER');
 return {start:f.start,end:f.end,country:f.country,device:f.device,page:f.page,query:f.query.trim()};
}
export const unfiltered=(f:GscFilters)=>!f.country&&!f.device&&!f.page&&!f.query;
export function queryBody(f:GscFilters,host:string,dimensions:string[],limit=ROW_LIMIT){
 const filters:{dimension:string;operator:string;expression:string}[]=[{dimension:'page',operator:'includingRegex',expression:'^https://(www\\.)?'+esc(host)+'(/|$)'}];
 if(f.page)filters.push({dimension:'page',operator:'equals',expression:f.page});
 if(f.country)filters.push({dimension:'country',operator:'equals',expression:f.country});
 if(f.device)filters.push({dimension:'device',operator:'equals',expression:f.device});
 if(f.query)filters.push({dimension:'query',operator:'contains',expression:f.query});
 return {startDate:f.start,endDate:f.end,type:'web',dataState:'final',dimensions,dimensionFilterGroups:[{groupType:'and',filters}],rowLimit:limit,aggregationType:'auto'};
}
export function parseRows(value:any,n:number,limit=ROW_LIMIT):GscRow[]{
 if(value?.rows===undefined)return [];
 if(!Array.isArray(value.rows)||value.rows.length>limit)throw Error('GSC_INVALID_RESPONSE');
 return value.rows.map((r:any)=>{
  const keys=r.keys??[];
  if(!Array.isArray(keys)||keys.length!==n||!keys.every((v:unknown)=>typeof v==='string'&&v.length<=2048)||!['clicks','impressions','ctr','position'].every(k=>typeof r[k]==='number'&&Number.isFinite(r[k])&&r[k]>=0)||r.ctr>1||r.clicks>r.impressions)throw Error('GSC_INVALID_RESPONSE');
  return {keys,clicks:r.clicks,impressions:r.impressions,ctr:r.ctr,position:r.position};
 });
}
export function total(rows:GscRow[]):Metrics|null{
 if(!rows.length)return null;
 const clicks=rows.reduce((n,r)=>n+r.clicks,0),impressions=rows.reduce((n,r)=>n+r.impressions,0);
 return {clicks,impressions,ctr:impressions?clicks/impressions:0,position:impressions?rows.reduce((n,r)=>n+r.position*r.impressions,0)/impressions:0};
}
export function dateSeries(f:GscFilters,rows:GscRow[]){
 const byDay=new Map(rows.map(r=>[r.keys[0],r]));
 return Array.from({length:daysBetween(f.start,f.end)},(_,i)=>{const day=addDays(f.start,i),r=byDay.get(day);return {day,metrics:r?total([r]):null};});
}
export function missingDateRanges(f:GscFilters,known:Set<string>){
 const needed=dateSeries(f,[]).map(r=>r.day).filter(d=>!known.has(d)||d>=addDays(f.end,-6));
 const ranges:{start:string;end:string}[]=[];
 for(const d of needed){const last=ranges.at(-1);if(last&&addDays(last.end,1)===d)last.end=d;else ranges.push({start:d,end:d});}
 // Limit API calls for fragmented history: refresh the whole interval if needed.
 return ranges.length>3?[{start:f.start,end:f.end}]:ranges;
}
export function opportunities(report:GscReportData){
 const items:{kind:string;query:string;pages:string[];metrics:Metrics}[]=[];
 for(const r of report.queries){
  if(r.impressions>=100&&r.ctr<0.02)items.push({kind:'LOW_CTR',query:r.keys[0],pages:[],metrics:r});
  if(r.impressions>=30&&r.position>=8&&r.position<=20)items.push({kind:'POSITION',query:r.keys[0],pages:[],metrics:r});
 }
 const groups=new Map<string,GscRow[]>();
 for(const r of report.pairs){const key=r.keys[1]+'\u0000'+r.keys[2];groups.set(key,[...(groups.get(key)??[]),r]);}
 for(const rows of groups.values()){const pages=[...new Set(rows.filter(r=>r.impressions>=10).map(r=>r.keys[0]))];if(pages.length>1)items.push({kind:'OVERLAP',query:rows[0].keys[1],pages,metrics:total(rows)!});}
 return items.sort((a,b)=>b.metrics.impressions-a.metrics.impressions).slice(0,80);
}
export const cleanQuery=(s:string)=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
export const country3=(code:string)=>({US:'usa',JP:'jpn',GB:'gbr',IT:'ita',DE:'deu',FR:'fra',ES:'esp',CA:'can',AU:'aus',CH:'che',AT:'aut',NL:'nld',BE:'bel',PT:'prt',SE:'swe',DK:'dnk',NO:'nor',FI:'fin',IE:'irl',PL:'pol',CZ:'cze',GR:'grc',KR:'kor',CN:'chn',HK:'hkg',SG:'sgp',AE:'are',SA:'sau',IN:'ind',BR:'bra',MX:'mex',NZ:'nzl'} as Record<string,string>)[code]??null;
export function relevantPairs(report:GscReportData,urls:string[],country:string){
 return report.pairs.filter(r=>urls.includes(r.keys[0])&&(!country||r.keys[2]===country));
}
export function inspectionResult(v:any){
 const r=v?.inspectionResult;if(!r||typeof r!=='object')throw Error('GSC_INVALID_RESPONSE');
 const i=r.indexStatusResult??{};
 const text=(x:unknown)=>typeof x==='string'?x.slice(0,2048):null;
 return {verdict:text(i.verdict),coverageState:text(i.coverageState),robotsTxtState:text(i.robotsTxtState),indexingState:text(i.indexingState),lastCrawlTime:text(i.lastCrawlTime),pageFetchState:text(i.pageFetchState),googleCanonical:text(i.googleCanonical),userCanonical:text(i.userCanonical),sitemap:Array.isArray(i.sitemap)?i.sitemap.filter((x:unknown)=>typeof x==='string').slice(0,20):[],mobileVerdict:text(r.mobileUsabilityResult?.verdict),richVerdict:text(r.richResultsResult?.verdict)};
}

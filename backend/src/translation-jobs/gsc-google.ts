import {GSC_SCOPE,allowedProperty,parseRows,queryBody,inspectionResult,type GscFilters} from './gsc-domain.js';
export type GoogleConfig={clientId:string;clientSecret:string;redirectUri:string;key:Buffer};
export type GoogleProperty={siteUrl:string;permissionLevel:string};
export class GscGoogle{
 constructor(private readonly config:GoogleConfig){}
 private async json(url:string,init:RequestInit){
  let r:Response;try{r=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)});}catch{throw Error('GSC_GOOGLE_UNAVAILABLE');}
  if(!r.ok){if(r.status===429)throw Error('GSC_GOOGLE_QUOTA');if(r.status===401||r.status===403)throw Error('GSC_GOOGLE_PERMISSION');if(url==='https://oauth2.googleapis.com/token'&&r.status===400)throw Error('GSC_RECONNECT_REQUIRED');throw Error('GSC_GOOGLE_UNAVAILABLE');}
  try{const x=await r.text();if(x.length>4_000_000)throw Error();return JSON.parse(x);}catch{throw Error('GSC_INVALID_RESPONSE');}
 }
 private token(params:Record<string,string>){
  return this.json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:this.config.clientId,client_secret:this.config.clientSecret,...params})});
 }
 async exchange(code:string,verifier:string){
  const r=await this.token({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:this.config.redirectUri});
  if(typeof r.refresh_token!=='string'||!r.refresh_token||r.refresh_token.length>4096||typeof r.access_token!=='string'||!r.access_token||typeof r.scope!=='string'||r.scope.trim()!==GSC_SCOPE)throw Error('GSC_READONLY_CONSENT_REQUIRED');
  return {refresh:r.refresh_token,access:r.access_token};
 }
 async refresh(refresh:string){
  const r=await this.token({grant_type:'refresh_token',refresh_token:refresh});
  if(typeof r.access_token!=='string'||!r.access_token||r.scope!==undefined&&(typeof r.scope!=='string'||r.scope.trim()!==GSC_SCOPE))throw Error('GSC_RECONNECT_REQUIRED');
  return r.access_token as string;
 }
 async revoke(refresh:string){
  try{const r=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:refresh})});return r.ok;}catch{return false;}
 }
 private call(token:string,url:string,body?:unknown){
  return this.json(url,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 }
 async properties(token:string,host:string):Promise<GoogleProperty[]>{
  const v=await this.call(token,'https://www.googleapis.com/webmasters/v3/sites');
  if(v.siteEntry!==undefined&&!Array.isArray(v.siteEntry))throw Error('GSC_INVALID_RESPONSE');
  return (v.siteEntry??[]).filter((x:any)=>allowedProperty(x?.siteUrl,host)&&['siteOwner','siteFullUser','siteRestrictedUser'].includes(x.permissionLevel)).map((x:any)=>({siteUrl:x.siteUrl,permissionLevel:x.permissionLevel}));
 }
 async query(token:string,property:string,host:string,f:GscFilters,dimensions:string[],limit=500){
  const v=await this.call(token,'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/searchAnalytics/query',queryBody(f,host,dimensions,limit));
  return parseRows(v,dimensions.length,limit);
 }
 async sitemap(token:string,property:string){
  const v=await this.call(token,'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/sitemaps');
  if(v.sitemap!==undefined&&!Array.isArray(v.sitemap))throw Error('GSC_INVALID_RESPONSE');
  const raw=(v.sitemap??[]) as any[];
  return raw.slice(0,100).map(s=>({path:typeof s.path==='string'?s.path.slice(0,2048):'',lastSubmitted:typeof s.lastSubmitted==='string'?s.lastSubmitted:null,lastDownloaded:typeof s.lastDownloaded==='string'?s.lastDownloaded:null,errors:String(s.errors??'0'),warnings:String(s.warnings??'0'),pending:s.isPending===true}));
 }
 async inspect(token:string,property:string,url:string){
  return inspectionResult(await this.call(token,'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{inspectionUrl:url,siteUrl:property,languageCode:'it-IT'}));
 }
}

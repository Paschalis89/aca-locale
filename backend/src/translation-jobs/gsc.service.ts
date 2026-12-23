import {BadRequestException,ConflictException,HttpException,Injectable,NotFoundException,OnModuleInit,OnModuleDestroy} from '@nestjs/common';
import type {Prisma} from '../generated/prisma/client.js';
import {PrismaService} from '../database/prisma.service.js';
import {GscGoogle,type GoogleConfig,type GoogleProperty} from './gsc-google.js';
import {GSC_SCOPE,ROW_LIMIT,LEASE_MS,nonce,digest,pkce,seal,unseal,tokenKey,hostBase,validHost,allowedProperty,validPage,parseFilters,defaultFilters,daysBetween,addDays,unfiltered,missingDateRanges,dateSeries,total,opportunities,country3,relevantPairs,cleanQuery,type GscFilters,type GscReportData,type GscRow} from './gsc-domain.js';
const json=(v:unknown)=>JSON.parse(JSON.stringify(v));
const code=(e:unknown)=>e instanceof Error&&/^GSC_[A-Z_]{1,60}$/.test(e.message)?e.message:'GSC_UNAVAILABLE';
const ident=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const tokenLike=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(v);
const castReport=(v:unknown)=>v as GscReportData;
type Connection={shopId:string;property:string|null;revision:number;refreshCipher:string;properties:unknown;enabled:boolean;nextSyncAt:Date|null;lastError:string|null};
@Injectable()
export class GscService implements OnModuleInit,OnModuleDestroy{
 private timer?:ReturnType<typeof setInterval>;
 private ticking=false;
 constructor(private readonly prisma:PrismaService){}
 private config():GoogleConfig|null{
  const clientId=process.env.GSC_CLIENT_ID?.trim(),clientSecret=process.env.GSC_CLIENT_SECRET?.trim(),redirectUri=process.env.GSC_REDIRECT_URI?.trim(),key=tokenKey(process.env.GSC_TOKEN_KEY?.trim());
  if(!clientId||!clientSecret||!redirectUri||!key)return null;
  try{const u=new URL(redirectUri);if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||u.pathname!=='/gsc/callback')return null;}catch{return null;}
  return {clientId,clientSecret,redirectUri,key};
 }
 private required(){const c=this.config();if(!c)throw new BadRequestException('GSC_NOT_CONFIGURED');return c;}
 private async shop(domain:string){
  const s=await this.prisma.shop.findUnique({where:{shopifyDomain:domain},select:{id:true,shopifyDomain:true,status:true,primaryDomainHost:true,sourceLocale:true,languages:{select:{language:{select:{locale:true}}}}}});
  if(!s||s.status!=='ACTIVE')throw new NotFoundException('GSC_SHOP_UNAVAILABLE');
  const host=hostBase(s.primaryDomainHost);
  return {...s,host:validHost(host)&&!host.endsWith('.myshopify.com')?host:''};
 }
 private async lock(tx:Prisma.TransactionClient,shopId:string){await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${shopId}),hashtext('ACA_GSC'))::text`;}
 private async idle(tx:Prisma.TransactionClient,shopId:string){
  if(await tx.gscReport.count({where:{shopId,status:'RUNNING',createdAt:{gte:new Date(Date.now()-LEASE_MS)}}}))throw new ConflictException('GSC_SYNC_IN_PROGRESS');
 }
 private async connected(domain:string){
  const s=await this.shop(domain),c=await this.prisma.gscConnection.findUnique({where:{shopId:s.id}});
  if(!c||!c.property||!allowedProperty(c.property,s.host))throw new BadRequestException('GSC_PROPERTY_REQUIRED');
  return {s,c,property:c.property};
 }
 private async access(c:Connection,config:GoogleConfig){return new GscGoogle(config).refresh(unseal(config.key,c.shopId,c.refreshCipher));}
 async status(domain:string,reportId?:string){
  const s=await this.shop(domain),c=await this.prisma.gscConnection.findUnique({where:{shopId:s.id}});
  const property=c?.property&&allowedProperty(c.property,s.host)?c.property:null;
  const reports=property?await this.prisma.gscReport.findMany({where:{shopId:s.id,property},orderBy:{createdAt:'desc'},take:20,select:{id:true,filters:true,status:true,origin:true,createdAt:true,finishedAt:true,errorCode:true}}):[];
  if(reportId!==undefined&&!ident(reportId))throw new BadRequestException('GSC_INVALID_REPORT');
  const selected=property?await this.prisma.gscReport.findFirst({where:{shopId:s.id,property,status:'COMPLETED',...(reportId?{id:reportId}:{})},orderBy:{createdAt:'desc'},select:{id:true,filters:true,report:true,finishedAt:true}}):null;
  const report=selected?.report?castReport(selected.report):null;
  return {configured:!!this.config(),host:s.host,connected:!!c,property,properties:c&&Array.isArray(c.properties)?(c.properties as unknown as GoogleProperty[]).filter(p=>allowedProperty(p.siteUrl,s.host)):[],enabled:!!c?.enabled,nextSyncAt:c?.nextSyncAt??null,lastError:c?.lastError??null,defaults:defaultFilters(),runs:reports.map(r=>({...r,status:r.status==='RUNNING'&&Date.now()-r.createdAt.getTime()>LEASE_MS?'INTERRUPTED':r.status})),selected:report&&selected?{...selected,report,opportunities:opportunities(report)}:null};
 }
 async begin(domain:string){
  const config=this.required(),s=await this.shop(domain);if(!s.host)throw new BadRequestException('GSC_STOREFRONT_REQUIRED');
  const ticket=nonce(),verifier=nonce();
  await this.prisma.$transaction(async tx=>{
   await this.lock(tx,s.id);await this.idle(tx,s.id);
   if(await tx.gscOAuthAttempt.count({where:{shopId:s.id,createdAt:{gte:new Date(Date.now()-60000)}}})>=3)throw new HttpException('GSC_RATE_LIMIT',429);
   await tx.gscOAuthAttempt.deleteMany({where:{shopId:s.id,expiresAt:{lt:new Date()}}});
   await tx.gscOAuthAttempt.updateMany({where:{shopId:s.id,status:{in:['CREATED','LAUNCHED','CONSUMED']}},data:{status:'SUPERSEDED',verifierCipher:''}});
   await tx.gscOAuthAttempt.create({data:{ticketHash:digest(ticket),shopId:s.id,verifierCipher:seal(config.key,s.id,verifier),expiresAt:new Date(Date.now()+10*60000)}});
  });
  return {ticket};
 }
 async launch(ticket:unknown){
  const config=this.required();if(!tokenLike(ticket))throw new BadRequestException('GSC_OAUTH_INVALID');
  const a=await this.prisma.gscOAuthAttempt.findUnique({where:{ticketHash:digest(ticket)},include:{shop:{select:{status:true}}}});
  if(!a||a.shop.status!=='ACTIVE'||a.status!=='CREATED'||a.expiresAt<=new Date())throw new BadRequestException('GSC_OAUTH_INVALID');
  const state=nonce(),proof=nonce();
  const claimed=await this.prisma.gscOAuthAttempt.updateMany({where:{ticketHash:a.ticketHash,status:'CREATED',expiresAt:{gt:new Date()}},data:{stateHash:digest(state),proofHash:digest(proof),status:'LAUNCHED'}});
  if(claimed.count!==1)throw new BadRequestException('GSC_OAUTH_INVALID');
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUri,scope:GSC_SCOPE,response_type:'code',access_type:'offline',prompt:'consent',include_granted_scopes:'false',state,code_challenge:pkce(unseal(config.key,a.shopId,a.verifierCipher)),code_challenge_method:'S256'}).toString();
  return {url:url.href,proof};
 }
 async callback(body:any){
  const config=this.required();
  if(!tokenLike(body?.state)||!tokenLike(body?.proof)||typeof body?.code!=='string'||body.code.length>4096||!body.code)throw new BadRequestException('GSC_OAUTH_INVALID');
  const a=await this.prisma.gscOAuthAttempt.findUnique({where:{stateHash:digest(body.state)},include:{shop:{select:{status:true,shopifyDomain:true}}}});
  if(!a||a.status!=='LAUNCHED'||a.expiresAt<=new Date()||a.proofHash!==digest(body.proof)||a.shop.status!=='ACTIVE')throw new BadRequestException('GSC_OAUTH_INVALID');
  // Consume before token exchange; a reused or concurrent callback never initiates a second exchange.
  const used=await this.prisma.gscOAuthAttempt.updateMany({where:{ticketHash:a.ticketHash,status:'LAUNCHED',expiresAt:{gt:new Date()}},data:{status:'CONSUMED',verifierCipher:''}});
  if(used.count!==1)throw new BadRequestException('GSC_OAUTH_INVALID');
  const s=await this.shop(a.shop.shopifyDomain),google=new GscGoogle(config);
  const credentials=await google.exchange(body.code,unseal(config.key,s.id,a.verifierCipher));
  const properties=await google.properties(credentials.access,s.host);
  await this.prisma.$transaction(async tx=>{
   await this.lock(tx,s.id);await this.idle(tx,s.id);
   if(!await tx.gscOAuthAttempt.findFirst({where:{ticketHash:a.ticketHash,shopId:s.id,status:'CONSUMED',expiresAt:{gt:new Date()}}}))throw new ConflictException('GSC_OAUTH_INVALID');
   await tx.gscOAuthAttempt.update({where:{ticketHash:a.ticketHash},data:{status:'COMPLETED'}});
   // A successful reconnection requires an explicit property selection again.
   await tx.gscConnection.upsert({where:{shopId:s.id},create:{shopId:s.id,refreshCipher:seal(config.key,s.id,credentials.refresh),properties:json(properties)},update:{refreshCipher:seal(config.key,s.id,credentials.refresh),properties:json(properties),property:null,enabled:false,nextSyncAt:null,lastError:null,revision:{increment:1}}});
  });
  return {connected:true};
 }
 async refreshProperties(domain:string){
  const config=this.required(),s=await this.shop(domain),c=await this.prisma.gscConnection.findUnique({where:{shopId:s.id}});
  if(!c)throw new BadRequestException('GSC_CONNECT_REQUIRED');
  const properties=await new GscGoogle(config).properties(await this.access(c,config),s.host);
  const keep=properties.some(p=>p.siteUrl===c.property);
  const result=await this.prisma.$transaction(async tx=>{await this.lock(tx,s.id);await this.idle(tx,s.id);return tx.gscConnection.updateMany({where:{shopId:s.id,revision:c.revision,refreshCipher:c.refreshCipher},data:{properties:json(properties),...(keep?{}:{property:null,enabled:false,nextSyncAt:null}),revision:{increment:1},lastError:null}});});
  if(result.count!==1)throw new ConflictException('GSC_CONTEXT_CHANGED');
  return {updated:true};
 }
 async select(domain:string,property:unknown){
  const s=await this.shop(domain);
  if(!allowedProperty(property,s.host)||typeof property!=='string')throw new BadRequestException('GSC_INVALID_PROPERTY');
  await this.prisma.$transaction(async tx=>{
   await this.lock(tx,s.id);await this.idle(tx,s.id);
   const c=await tx.gscConnection.findUnique({where:{shopId:s.id}});
   if(!c||!Array.isArray(c.properties)||!(c.properties as unknown as GoogleProperty[]).some(p=>p.siteUrl===property))throw new BadRequestException('GSC_INVALID_PROPERTY');
   await tx.gscConnection.update({where:{shopId:s.id},data:{property,revision:{increment:1},enabled:false,nextSyncAt:null,lastError:null}});
  });return {selected:true};
 }
 async schedule(domain:string,enabled:unknown){
  if(typeof enabled!=='boolean')throw new BadRequestException('GSC_INVALID_ACTION');
  const {s,c}=await this.connected(domain);
  if(enabled)this.required();
  const result=await this.prisma.gscConnection.updateMany({where:{shopId:s.id,revision:c.revision,refreshCipher:c.refreshCipher},data:{enabled,nextSyncAt:enabled?new Date(Date.now()+86400000):null}});
  if(!result.count)throw new ConflictException('GSC_CONTEXT_CHANGED');return {enabled};
 }
 async disconnect(domain:string){
  const s=await this.shop(domain),config=this.config();
  const c=await this.prisma.$transaction(async tx=>{
   await this.lock(tx,s.id);await this.idle(tx,s.id);
   const old=await tx.gscConnection.findUnique({where:{shopId:s.id}});
   await tx.gscConnection.deleteMany({where:{shopId:s.id}});
   await tx.gscOAuthAttempt.deleteMany({where:{shopId:s.id}});
   return old;
  });
  let revoked=false;if(c&&config)try{revoked=await new GscGoogle(config).revoke(unseal(config.key,s.id,c.refreshCipher));}catch{}
  return {disconnected:true,revoked};
 }
 async sync(domain:string,input:unknown,origin:'MANUAL'|'SCHEDULED'='MANUAL'){
  const config=this.required(),{s,c,property}=await this.connected(domain);
  let filters:GscFilters;try{filters=parseFilters(input,s.host,property);}catch(e){throw new BadRequestException(code(e));}
  const run=await this.prisma.$transaction(async tx=>{
   await this.lock(tx,s.id);
   const now=new Date();
   await tx.gscReport.updateMany({where:{shopId:s.id,status:'RUNNING',createdAt:{lt:new Date(Date.now()-LEASE_MS)}},data:{status:'INTERRUPTED',finishedAt:now,errorCode:'GSC_LEASE_EXPIRED'}});
   await this.idle(tx,s.id);
   const latest=await tx.gscConnection.findUnique({where:{shopId:s.id}});
   if(!latest||latest.revision!==c.revision||latest.refreshCipher!==c.refreshCipher||latest.property!==property||origin==='SCHEDULED'&&(!latest.enabled||!latest.nextSyncAt||latest.nextSyncAt>now))throw new ConflictException('GSC_CONTEXT_CHANGED');
   if(await tx.gscReport.count({where:{shopId:s.id,createdAt:{gte:new Date(Date.now()-60000)}}})>=1||await tx.gscReport.count({where:{shopId:s.id,createdAt:{gte:new Date(Date.now()-86400000)}}})>=12)throw new HttpException('GSC_RATE_LIMIT',429);
   if(latest.enabled)await tx.gscConnection.update({where:{shopId:s.id},data:{nextSyncAt:new Date(Date.now()+86400000)}});
   return tx.gscReport.create({data:{shopId:s.id,property,filters:json(filters),origin,status:'RUNNING'},select:{id:true}});
  });
  void this.execute(s,c,property,filters,run.id,config).catch(()=>{});
  return {id:run.id,status:'RUNNING'};
 }
 private async execute(s:{id:string;host:string},c:Connection,property:string,f:GscFilters,id:string,config:GoogleConfig){
  try{
   const google=new GscGoogle(config),token=await this.access(c,config);
   const fetchRows=(dims:string[],filters=f,limit=ROW_LIMIT)=>google.query(token,property,s.host,filters,dims,limit);
   const previousEnd=addDays(f.start,-1),previousStart=addDays(previousEnd,1-daysBetween(f.start,f.end));
   const metrics=total(await fetchRows([],f,1)),previous=total(await fetchRows([],{...f,start:previousStart,end:previousEnd},1));
   let trend:{day:string;metrics:ReturnType<typeof total>}[];
   const newDays:{day:string;metrics:ReturnType<typeof total>}[]=[];
   if(unfiltered(f)){
    const saved=await this.prisma.gscDay.findMany({where:{shopId:s.id,property,day:{gte:f.start,lte:f.end}},select:{day:true,metrics:true}});
    const map=new Map(saved.map(d=>[d.day,(d.metrics as {value:ReturnType<typeof total>}).value]));
    for(const range of missingDateRanges(f,new Set(map.keys()))){const values=dateSeries({...f,...range},await fetchRows(['date'],{...f,...range},MAX_DATE_ROWS));for(const d of values){map.set(d.day,d.metrics);newDays.push(d);}}
    trend=dateSeries(f,[]).map(d=>({day:d.day,metrics:map.get(d.day)??null}));
   }else trend=dateSeries(f,await fetchRows(['date'],f,MAX_DATE_ROWS));
   const queries=await fetchRows(['query']),pages=(await fetchRows(['page'])).filter(r=>validPage(r.keys[0],s.host,property)),countries=await fetchRows(['country']),devices=await fetchRows(['device']),pairs=(await fetchRows(['page','query','country'])).filter(r=>validPage(r.keys[0],s.host,property));
   let sitemaps:GscReportData['sitemaps']=null;try{sitemaps=(await google.sitemap(token,property)).filter(x=>validPage(x.path,s.host,property));}catch{}
   const detail={queries,pages,countries,devices,pairs};
   const report:GscReportData={total:metrics,previous,previousStart,previousEnd,trend,...detail,truncated:Object.entries(detail).filter(([,v])=>v.length===ROW_LIMIT).map(([k])=>k),sitemaps};
   await this.prisma.$transaction(async tx=>{
    await this.lock(tx,s.id);
    const latest=await tx.gscConnection.findUnique({where:{shopId:s.id}});
    const run=await tx.gscReport.findFirst({where:{id,shopId:s.id,status:'RUNNING',createdAt:{gte:new Date(Date.now()-LEASE_MS)}}});
    if(!latest||latest.revision!==c.revision||latest.refreshCipher!==c.refreshCipher||!run)throw Error('GSC_CONTEXT_CHANGED');
    for(const day of newDays)await tx.gscDay.upsert({where:{shopId_property_day:{shopId:s.id,property,day:day.day}},create:{shopId:s.id,property,day:day.day,metrics:json({value:day.metrics})},update:{metrics:json({value:day.metrics}),recordedAt:new Date()}});
    await tx.gscReport.update({where:{id},data:{status:'COMPLETED',report:json(report),finishedAt:new Date()}});
    await tx.gscConnection.update({where:{shopId:s.id},data:{lastError:null}});
   },{timeout:20000});
  }catch(e){const errorCode=code(e);await this.prisma.$transaction([this.prisma.gscReport.updateMany({where:{id,shopId:s.id,status:'RUNNING'},data:{status:'FAILED',errorCode,finishedAt:new Date()}}),this.prisma.gscConnection.updateMany({where:{shopId:s.id,revision:c.revision,refreshCipher:c.refreshCipher},data:{lastError:errorCode,...(errorCode==='GSC_RECONNECT_REQUIRED'||errorCode==='GSC_GOOGLE_PERMISSION'?{enabled:false,nextSyncAt:null}:{})}})]);}
 }
 onModuleInit(){this.timer=setInterval(()=>void this.tick(),60000);this.timer.unref?.();}
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
 private async tick(){
  if(this.ticking||!this.config())return;this.ticking=true;
  try{const rows=await this.prisma.gscConnection.findMany({where:{enabled:true,nextSyncAt:{lte:new Date()},shop:{status:'ACTIVE'}},take:5,include:{shop:{select:{shopifyDomain:true}}}});for(const r of rows)try{await this.sync(r.shop.shopifyDomain,defaultFilters(),'SCHEDULED');}catch{await this.prisma.gscConnection.updateMany({where:{shopId:r.shopId,revision:r.revision,refreshCipher:r.refreshCipher,enabled:true,nextSyncAt:{lte:new Date()}},data:{nextSyncAt:new Date(Date.now()+15*60000)}});}}catch{}finally{this.ticking=false;}
 }
 private async resource(domain:string,gid:string,locale:string){
  const s=await this.shop(domain);
  if(typeof gid!=='string'||gid.length>300||typeof locale!=='string'||!s.languages.some(l=>l.language.locale===locale))throw new BadRequestException('GSC_RESOURCE_INVALID');
  const resource=await this.prisma.translationResource.findFirst({where:{shopId:s.id,shopifyResourceId:gid,deletedAt:null},select:{id:true,shopifyResourceId:true,resourceType:true}});
  if(!resource)throw new NotFoundException('GSC_RESOURCE_UNAVAILABLE');return {s,resource};
 }
 async resolve(domain:string,gid:string,locale:string){
  const {s,resource}=await this.resource(domain,gid,locale);
  const secret=process.env.ACA_LOCALE_INTERNAL_SECRET;
  if(!secret||process.env.ACA_LOCALE_WEB_INTERNAL_URL!=='http://web:3000')throw new BadRequestException('GSC_LINK_UNAVAILABLE');
  let links:string[];try{const r=await fetch('http://web:3000/internal/shopify/seo-audit-links',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','x-aca-locale-internal-secret':secret},body:JSON.stringify({shopifyDomain:s.shopifyDomain,gid,locale})});if(!r.ok)throw Error();const v=await r.json();if(!Array.isArray(v.links))throw Error();links=[...new Set<string>(v.links.filter((x:unknown)=>validPage(x,s.host,'sc-domain:'+s.host)))].slice(0,10);}catch{throw new BadRequestException('GSC_LINK_UNAVAILABLE');}
  await this.prisma.gscResourceLink.upsert({where:{shopId_resourceId_locale:{shopId:s.id,resourceId:resource.id,locale}},create:{shopId:s.id,resourceId:resource.id,locale,urls:json(links)},update:{urls:json(links),recordedAt:new Date()}});
  return this.resourceData(domain,gid,locale);
 }
 private async latestReport(shopId:string,property:string){
  const runs=await this.prisma.gscReport.findMany({where:{shopId,property,status:'COMPLETED'},orderBy:{createdAt:'desc'},take:30,select:{id:true,filters:true,report:true,finishedAt:true}});
  return runs.find(r=>r.report&&unfiltered(r.filters as GscFilters))??null;
 }
 async resourceData(domain:string,gid:string,locale:string){
  const {s,resource}=await this.resource(domain,gid,locale),c=await this.prisma.gscConnection.findUnique({where:{shopId:s.id}});
  const link=await this.prisma.gscResourceLink.findUnique({where:{shopId_resourceId_locale:{shopId:s.id,resourceId:resource.id,locale}}});
  const urls=c?.property&&allowedProperty(c.property,s.host)&&Array.isArray(link?.urls)?(link.urls as string[]).filter(url=>validPage(url,s.host,c.property!)):[];
  const report=c?.property&&allowedProperty(c.property,s.host)?await this.latestReport(s.id,c.property):null;
  const inspections=c?.property&&urls.length?await this.prisma.gscInspection.findMany({where:{shopId:s.id,property:c.property,url:{in:urls}},orderBy:{createdAt:'desc'},take:30,select:{url:true,result:true,createdAt:true}}):[];
  const mappings=await this.prisma.seoKeywordMapping.findMany({where:{shopId:s.id,resourceId:resource.id,locale},take:100,select:{id:true,country:true,marketId:true,keywords:true}});
  const pairs:GscRow[]=report?relevantPairs(castReport(report.report),urls,'').slice(0,100):[];
  return {connected:!!c?.property&&allowedProperty(c.property,s.host),resourceId:resource.id,gid,locale,urls,recordedAt:link?.recordedAt??null,report:report?{id:report.id,filters:report.filters,finishedAt:report.finishedAt,pages:castReport(report.report).pages.filter(r=>urls.includes(r.keys[0])),pairs}:null,inspections,mappings:mappings.map(m=>({...m,metrics:country3(m.country)?(Array.isArray(m.keywords)?m.keywords:[]).filter((kw:any)=>typeof kw?.phrase==="string").map((kw:any)=>({phrase:kw.phrase,metrics:total(pairs.filter(r=>r.keys[2]===country3(m.country)&&cleanQuery(r.keys[1])===cleanQuery(kw.phrase)))})):[]}))};
 }
 async advisorEvidence(domain:string,gid:string,locale:string,country:string){
  const d=await this.resourceData(domain,gid,locale),iso=country3(country);
  if(!d.report||!iso||!d.urls.length||!d.recordedAt||Date.now()-d.recordedAt.getTime()>7*86400000)return null;
  const pairs=d.report.pairs.filter(r=>r.keys[2]===iso).slice(0,15);
  return pairs.length?{reportId:d.report.id,period:d.report.filters,urls:d.urls,country:iso,queries:pairs.map(r=>({query:r.keys[1],page:r.keys[0],clicks:r.clicks,impressions:r.impressions,ctr:r.ctr,position:r.position})),note:'Top recorded GSC rows for verified URLs, country and period; not market search volume.'}:null;
 }
 async inspect(domain:string,url:unknown){
  const config=this.required(),{s,c,property}=await this.connected(domain);
  if(!validPage(url,s.host,property))throw new BadRequestException('GSC_INVALID_URL');
  // Fixed, quota-limited external read. Atomic reservation prevents concurrent quota bypass.
  const attempt=await this.prisma.$transaction(async tx=>{
   await this.lock(tx,s.id);
   if(!await tx.gscConnection.findFirst({where:{shopId:s.id,revision:c.revision,refreshCipher:c.refreshCipher,property}}))throw new ConflictException('GSC_CONTEXT_CHANGED');
   if(await tx.gscInspection.count({where:{shopId:s.id,createdAt:{gte:new Date(Date.now()-60000)}}})>=3||await tx.gscInspection.count({where:{shopId:s.id,createdAt:{gte:new Date(Date.now()-86400000)}}})>=100)throw new HttpException('GSC_INSPECTION_LIMIT',429);
   return tx.gscInspection.create({data:{shopId:s.id,property,url,result:{status:'RUNNING'}}});
  });
  try{const result=await new GscGoogle(config).inspect(await this.access(c,config),property,url);const latest=await this.prisma.gscConnection.findUnique({where:{shopId:s.id}});if(!latest||latest.revision!==c.revision||latest.refreshCipher!==c.refreshCipher)throw Error('GSC_CONTEXT_CHANGED');return await this.prisma.gscInspection.update({where:{id:attempt.id},data:{result:json({status:'COMPLETED',...result})},select:{url:true,result:true,createdAt:true}});}
  catch(e){await this.prisma.gscInspection.update({where:{id:attempt.id},data:{result:{status:'FAILED',errorCode:code(e)}}});throw new BadRequestException(code(e));}
 }
 async inspections(domain:string){
  const {s,property}=await this.connected(domain);return this.prisma.gscInspection.findMany({where:{shopId:s.id,property},orderBy:{createdAt:'desc'},take:30,select:{url:true,result:true,createdAt:true}});
 }
}
const MAX_DATE_ROWS=100;

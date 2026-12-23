import {BadRequestException,ConflictException,HttpException,Injectable,NotFoundException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {Prisma} from '../generated/prisma/client.js';
import {PrismaService} from '../database/prisma.service.js';
import {SeoAuditSourceService,type AuditResource,type ResourceAudit} from './seo-audit-source.service.js';

const MAX_RESOURCES=10, DAILY_RESOURCES=60, HISTORY=20, CLAIM_MS=90_000, IDLE_MS=15*60_000;
const types:Record<string,string>={Product:'PRODUCT',Collection:'COLLECTION',Page:'PAGE',Article:'ARTICLE',Blog:'BLOG'};
const gidType=(gid:unknown)=>typeof gid==='string'?types[gid.match(/^gid:\/\/shopify\/(Product|Collection|Page|Article|Blog)\/[1-9]\d{0,19}$/)?.[1]??'']:undefined;
const validLocale=(locale:unknown):locale is string=>typeof locale==='string'&&locale.length<=40&&/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(locale);
const runSelect={id:true,locale:true,status:true,plan:true,results:true,total:true,completed:true,createdAt:true,updatedAt:true,finishedAt:true,claimedAt:true} as const;
type Run=Prisma.SeoTechnicalAuditRunGetPayload<{select:typeof runSelect}>;
function publicRun(run:Run){
 const now=Date.now();
 const expired=run.claimedAt?now-run.claimedAt.getTime()>CLAIM_MS:run.status==='RUNNING'&&now-run.updatedAt.getTime()>IDLE_MS;
 return {...run,status:expired&&run.status==='RUNNING'?'INTERRUPTED':run.status,claimedAt:undefined,busy:!!run.claimedAt&&!expired};
}
@Injectable()
export class SeoAuditService{
 constructor(private readonly prisma:PrismaService,private readonly source:SeoAuditSourceService){}
 private async shop(domain:string){
  const shop=await this.prisma.shop.findUnique({where:{shopifyDomain:domain},select:{id:true,status:true,languages:{where:{published:true},select:{language:{select:{locale:true}}}}}});
  if(!shop||shop.status!=='ACTIVE')throw new NotFoundException('SEO_AUDIT_SHOP_UNAVAILABLE');
  return shop;
 }
 private lock(tx:Prisma.TransactionClient,shopId:string){
  return tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${shopId}),hashtext('ACA_SEO_TECHNICAL_AUDIT'))::text`;
 }
 private async expire(tx:Prisma.TransactionClient,shopId:string){
  const now=new Date();
  await tx.seoTechnicalAuditRun.updateMany({where:{shopId,status:'RUNNING',OR:[
   {claimedAt:{lt:new Date(now.getTime()-CLAIM_MS)}},{claimedAt:null,updatedAt:{lt:new Date(now.getTime()-IDLE_MS)}}
  ]},data:{status:'INTERRUPTED',claimToken:null,claimedAt:null,finishedAt:now}});
  await tx.seoTechnicalAuditRun.updateMany({where:{shopId,status:'STOPPED',claimedAt:{lt:new Date(now.getTime()-CLAIM_MS)}},data:{claimToken:null,claimedAt:null}});
 }
 async history(domain:string,locale:unknown){
  if(!validLocale(locale))throw new BadRequestException('SEO_AUDIT_INVALID_LOCALE');
  const shop=await this.shop(domain);
  const runs=await this.prisma.seoTechnicalAuditRun.findMany({where:{shopId:shop.id,locale},take:HISTORY,orderBy:[{createdAt:'desc'},{id:'desc'}],select:runSelect});
  const active=await this.prisma.seoTechnicalAuditRun.findFirst({where:{shopId:shop.id,OR:[{status:'RUNNING'},{claimedAt:{not:null}}]},orderBy:{createdAt:'desc'},select:runSelect});
  const current=active?publicRun(active):null;
  return {runs:runs.map(publicRun),active:current&&(current.status==='RUNNING'||current.busy)?{id:current.id,locale:current.locale,status:current.status,busy:current.busy}:null,
   eligible:shop.languages.some(l=>l.language.locale===locale),limits:{resources:MAX_RESOURCES,daily:DAILY_RESOURCES,markets:3,history:HISTORY}};
 }
 async start(domain:string,body:{locale?:unknown;gids?:unknown}){
  const locale=body.locale,gids=body.gids;
  if(!validLocale(locale)||!Array.isArray(gids)||gids.length<1||gids.length>MAX_RESOURCES||new Set(gids).size!==gids.length||gids.some(g=>!gidType(g)))throw new BadRequestException('SEO_AUDIT_INVALID_SCOPE');
  const shop=await this.shop(domain);
  if(!shop.languages.some(l=>l.language.locale===locale))throw new BadRequestException('SEO_AUDIT_LOCALE_UNPUBLISHED');
  const rows=await this.prisma.translationResource.findMany({where:{shopId:shop.id,deletedAt:null,shopifyResourceId:{in:gids},fields:{some:{deletedAt:null,states:{some:{targetLocale:locale}}}}},
   select:{resourceType:true,shopifyResourceId:true,fields:{where:{deletedAt:null,key:'title'},take:1,select:{sourceValue:true}}}});
  const plan:AuditResource[]=gids.map(gid=>{
   const matches=rows.filter(r=>r.shopifyResourceId===gid&&r.resourceType===gidType(gid));
   if(matches.length!==1)throw new NotFoundException('SEO_AUDIT_RESOURCE_UNAVAILABLE');
   return {gid,resourceType:matches[0].resourceType,title:matches[0].fields[0]?.sourceValue.slice(0,320)||gid};
  });
  return this.prisma.$transaction(async tx=>{
   await this.lock(tx,shop.id);await this.expire(tx,shop.id);
   if(await tx.seoTechnicalAuditRun.count({where:{shopId:shop.id,OR:[{status:'RUNNING'},{claimedAt:{not:null}}]}}))throw new ConflictException('SEO_AUDIT_IN_PROGRESS');
   const now=Date.now(),recent=await tx.seoTechnicalAuditRun.aggregate({where:{shopId:shop.id,createdAt:{gte:new Date(now-86400000)}},_sum:{total:true}});
   if((recent._sum.total??0)+plan.length>DAILY_RESOURCES||await tx.seoTechnicalAuditRun.count({where:{shopId:shop.id,createdAt:{gte:new Date(now-10000)}}}))throw new HttpException('SEO_AUDIT_RATE_LIMIT',429);
   const run=await tx.seoTechnicalAuditRun.create({data:{shopId:shop.id,locale,status:'RUNNING',plan:JSON.parse(JSON.stringify(plan)),results:[],total:plan.length},select:runSelect});
   return publicRun(run);
  });
 }
 private async find(tx:Prisma.TransactionClient,shopId:string,id:unknown){
  if(typeof id!=='string'||! /^[a-zA-Z0-9_-]{1,128}$/.test(id))throw new BadRequestException('SEO_AUDIT_INVALID_RUN');
  const run=await tx.seoTechnicalAuditRun.findFirst({where:{id,shopId},select:runSelect});
  if(!run)throw new NotFoundException('SEO_AUDIT_RUN_UNAVAILABLE');
  return run;
 }
 async step(domain:string,id:unknown){
  const shop=await this.shop(domain);
  const token=randomUUID();
  const claim=await this.prisma.$transaction(async tx=>{
   await this.lock(tx,shop.id);await this.expire(tx,shop.id);
   const run=await this.find(tx,shop.id,id);
   if(run.status!=='RUNNING'||run.claimedAt)return {run,resource:null};
   // Recheck local locale and resource scope before each paid-free public read.
   if(!shop.languages.some(l=>l.language.locale===run.locale))return {run:await tx.seoTechnicalAuditRun.update({where:{id:run.id},data:{status:'INTERRUPTED',finishedAt:new Date()},select:runSelect}),resource:null};
   const plan=run.plan as unknown as AuditResource[];
   const resource=plan[run.completed];
   if(!resource||!gidType(resource.gid)||resource.resourceType!==gidType(resource.gid)||run.completed>=run.total)throw new ConflictException('SEO_AUDIT_INVALID_PLAN');
   if(Date.now()-run.updatedAt.getTime()<500)throw new HttpException('SEO_AUDIT_RATE_LIMIT',429);
   const current=await tx.seoTechnicalAuditRun.update({where:{id:run.id},data:{claimToken:token,claimedAt:new Date()},select:runSelect});
   return {run:current,resource};
  });
  if(!claim.resource)return publicRun(claim.run);
  let result:ResourceAudit;
  try{
   const exists=await this.prisma.translationResource.count({where:{shopId:shop.id,shopifyResourceId:claim.resource.gid,resourceType:claim.resource.resourceType,deletedAt:null,fields:{some:{deletedAt:null,states:{some:{targetLocale:claim.run.locale}}}}}});
   result=exists===1?await this.source.inspect(domain,claim.run.locale,claim.resource):{...claim.resource,checkedAt:new Date().toISOString(),pages:[],reason:'RESOURCE_UNAVAILABLE',omitted:0};
  }catch{result={...claim.resource,checkedAt:new Date().toISOString(),pages:[],reason:'AUDIT_UNAVAILABLE',omitted:0};}
  return this.prisma.$transaction(async tx=>{
   await this.lock(tx,shop.id);
   const row=await tx.seoTechnicalAuditRun.findFirst({where:{id:claim.run.id,shopId:shop.id,claimToken:token},select:runSelect});
   if(!row)return publicRun(await this.find(tx,shop.id,claim.run.id));
   const completed=row.completed+1;
   const status=row.status==='STOPPED'?'STOPPED':completed>=row.total?'COMPLETED':'RUNNING';
   const run=await tx.seoTechnicalAuditRun.update({where:{id:row.id},data:{completed,status,claimToken:null,claimedAt:null,
    results:JSON.parse(JSON.stringify([...(row.results as unknown as ResourceAudit[]),result])),finishedAt:status==='RUNNING'?null:new Date()},select:runSelect});
   return publicRun(run);
  });
 }
 async stop(domain:string,id:unknown){
  const shop=await this.shop(domain);
  return this.prisma.$transaction(async tx=>{
   await this.lock(tx,shop.id);await this.expire(tx,shop.id);
   const run=await this.find(tx,shop.id,id);
   // Leave the in-flight reservation intact until it settles (or expires).
   if(run.status!=='RUNNING')return publicRun(run);
   return publicRun(await tx.seoTechnicalAuditRun.update({where:{id:run.id},data:{status:'STOPPED',finishedAt:new Date()},select:runSelect}));
  });
 }
}

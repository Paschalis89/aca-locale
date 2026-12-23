import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { Queue, Worker } from 'bullmq';
import { Prisma, type ThemeTranslationDraft, type ThemeManualBatch } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { AiRegistryService } from '../ai/ai-registry.service.js';
import { readDeepLQuota } from '../ai/provider-quota.js';
import { GlossaryService } from '../glossary/glossary.service.js';
import { protectGlossaryTerms } from '../glossary/glossary-rule.utils.js';
import { TranslationProviderRegistryService } from '../translation-engine/translation-provider-registry.service.js';
import { DeepLQuotaExceededError, DeepLRateLimitError } from '../translation-engine/deepl-translation.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { ThemeAiReviewService } from './theme-ai-review.service.js';
import { parseThemeResourceId, themeCategory } from './theme-resource-identity.js';
import { batchActive, safeBatchPlan, batchPlanMatches, batchDraftStatus, usableQuota, type BatchKey, type BatchEntry, type BatchField } from './theme-manual-batch-domain.js';

const json=(v:unknown)=>v as Prisma.InputJsonValue;
type Verified=BatchKey & {sourceValue:string;contentType:'TEXT'|'HTML'};
type BatchPayload={id:string};
type EndState='PAUSED'|'COMPLETED'|'BLOCKED'|'UNCERTAIN';
class BatchError extends Error {constructor(readonly code:string){super(code);}}
export const manualBatchPublicSelect = {
  id:true,state:true,total:true,completed:true,estimatedCharacters:true,billedCharacters:true,pauseRequested:true,
  currentKey:true,phase:true,errorCode:true,createdAt:true,updatedAt:true,finishedAt:true,
} as const; // no BigInt/plan/credentials sent to the browser
const fieldsOf=(draft:ThemeTranslationDraft)=>draft.selectedFields as unknown as BatchField[];
const entriesOf=(batch:ThemeManualBatch)=>batch.plan as unknown as BatchEntry[];
const queueName='aca-locale-manual-theme-batches';
const activeDraft=['DRAFT','PARTIAL_REVIEW'];
const recentClaim=(f:BatchField)=>typeof f.aiReviewClaimAt==='string' && Date.now()-Date.parse(f.aiReviewClaimAt)<240_000;

@Injectable()
export class ThemeManualBatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger=new Logger(ThemeManualBatchService.name);
  private queue?:Queue<BatchPayload>;
  private worker?:Worker<BatchPayload>;
  private timer?:ReturnType<typeof setInterval>;
  private recovering=false;
  constructor(private readonly prisma:PrismaService,private readonly config:ConfigService,
    private readonly registry:AiRegistryService,private readonly glossary:GlossaryService,
    private readonly providers:TranslationProviderRegistryService,private readonly validator:TranslationValidatorService,
    private readonly ai:ThemeAiReviewService){}

  async onModuleInit(){
    const url=new URL(this.config.get<string>('REDIS_URL')||'redis://127.0.0.1:6380');
    if(!['redis:','rediss:'].includes(url.protocol))throw new Error('Invalid REDIS_URL');
    const connection={host:url.hostname,port:Number(url.port||6379),db:Number(url.pathname.slice(1)||0),
      ...(url.username?{username:decodeURIComponent(url.username)}:{}),
      ...(url.password?{password:decodeURIComponent(url.password)}:{}),...(url.protocol==='rediss:'?{tls:{}}:{})};
    const prefix=this.config.get<string>('TRANSLATION_QUEUE_PREFIX')||'aca-locale';
    this.queue=new Queue<BatchPayload>(queueName,{connection,prefix});
    this.worker=new Worker<BatchPayload>(queueName,job=>this.process(job.data.id),{connection,prefix,concurrency:1,maxStalledCount:0});
    this.worker.on('error',()=>this.logger.error('Manual theme batch worker error.'));
    this.worker.on('failed',job=>{if(job)void this.recover();});
    this.queue.on('error',()=>this.logger.error('Manual theme batch queue error.'));
    await Promise.all([this.queue.waitUntilReady(),this.worker.waitUntilReady()]);
    this.timer=setInterval(()=>void this.recover(),30_000);
    this.timer.unref?.();
    void this.recover();
  }
  async onModuleDestroy(){
    if(this.timer)clearInterval(this.timer);
    await this.worker?.close();
    await this.queue?.close();
  }
  private async owned(domain:string,id:string){
    const draft=await this.prisma.themeTranslationDraft.findFirst({where:{id,shop:{shopifyDomain:domain,status:'ACTIVE'}}});
    if(!draft)throw new NotFoundException('Theme draft not found.');
    return draft;
  }
  private async quota(domain:string){
    const shops=await this.prisma.shop.findMany({where:{status:'ACTIVE'},select:{shopifyDomain:true},take:2});
    if(shops.length!==1||shops[0].shopifyDomain!==domain)throw new BatchError('QUOTA_UNAVAILABLE');
    try{
      const cfg=this.registry.getDeepLConfiguration();
      const value=await readDeepLQuota(cfg.apiUrl,cfg.apiKey);
      if(value)return value;
    }catch{/* no secrets in errors */}
    throw new BatchError('QUOTA_UNAVAILABLE');
  }
  private async verified(domain:string,draft:ThemeTranslationDraft,plan:BatchKey[]):Promise<Verified[]>{
    const secret=this.config.get<string>('ACA_LOCALE_INTERNAL_SECRET');
    if(!secret||this.config.get('ACA_LOCALE_WEB_INTERNAL_URL')!=='http://web:3000')throw new BatchError('SHOPIFY_UNAVAILABLE');
    if(draft.sourceLocale!=='it'||draft.targetLocale!=='en'||parseThemeResourceId(draft.resourceGid)?.themeId!==draft.themeId||
      themeCategory(draft.resourceGid)!==draft.resourceType)throw new BatchError('SOURCE_CHANGED');
    let body:any;
    try{
      const response=await fetch('http://web:3000/internal/shopify/theme-manual-batch',{
        method:'POST',headers:{'Content-Type':'application/json','X-ACA-Locale-Internal-Secret':secret},
        body:JSON.stringify({shopifyDomain:domain,themeId:draft.themeId,resourceGid:draft.resourceGid,sourceLocale:draft.sourceLocale,targetLocale:draft.targetLocale,plan}),
        signal:AbortSignal.timeout(45_000)});
      body=await response.json();
      if(!response.ok)throw new BatchError(['SOURCE_CHANGED','TARGET_CHANGED'].includes(body?.code)?body.code:'SHOPIFY_UNAVAILABLE');
    }catch(e){if(e instanceof BatchError)throw e;throw new BatchError('SHOPIFY_UNAVAILABLE');}
    if(!batchPlanMatches(body?.fields,plan)||body.fields.some((f:Verified)=>typeof f.sourceValue!=='string'||!f.sourceValue.trim()||f.sourceValue.length>25000||
      !['TEXT','HTML'].includes(f.contentType)||/^\s*(?:shopify:\/\/|https?:\/\/|gid:\/\/|mailto:|tel:)/i.test(f.sourceValue)||
      /<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(f.sourceValue)||/\{[%{][\s\S]*?[%}]\}/.test(f.sourceValue)||
      /^\s*[\[{]/.test(f.sourceValue)&&/"(?:type|children|blocks)"\s*:/.test(f.sourceValue)))throw new BatchError('SOURCE_CHANGED');
    return body.fields;
  }
  private async payload(domain:string,draft:ThemeTranslationDraft,field:Verified){
    const glossaryRules=await this.glossary.resolveRulesForText(domain,draft.sourceLocale,draft.targetLocale,field.sourceValue);
    const characters=Array.from(protectGlossaryTerms(field.sourceValue,glossaryRules,draft.targetLocale).text).length;
    return {characters,glossaryRules};
  }
  private async prepare(domain:string,id:string,requested:unknown){
    const draft=await this.owned(domain,id);
    const plan=safeBatchPlan(draft.selectedFields);
    if(!activeDraft.includes(draft.status)||!plan.length||!batchPlanMatches(requested,plan)||
      fieldsOf(draft).some(f=>f.publicationClaim||recentClaim(f)))throw new BatchError('BATCH_CHANGED');
    const archive=await this.prisma.translationWorkspaceEvent.findFirst({where:{shopId:draft.shopId,kind:'THEME',workId:id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
    if(archive?.action==='ARCHIVE')throw new BatchError('BATCH_CHANGED');
    const verified=await this.verified(domain,draft,plan);
    const entries:BatchEntry[]=[];
    for(const f of verified){const p=await this.payload(domain,draft,f);entries.push({key:f.key,digest:f.digest,characters:p.characters});}
    const estimatedCharacters=entries.reduce((n,f)=>n+f.characters,0);
    const quota=await this.quota(domain);
    return {draft,entries,estimatedCharacters,quota};
  }
  private publicError(error:unknown):never{
    const code=error instanceof BatchError?error.code:'BATCH_UNAVAILABLE';
    throw new ConflictException({code,message:code});
  }
  async preview(domain:string,id:string,plan:unknown){
    try{
      const p=await this.prepare(domain,id,plan);
      return {total:p.entries.length,estimatedCharacters:p.estimatedCharacters,quota:{used:p.quota.used,limit:p.quota.limit,remaining:p.quota.remaining},
        allowed:usableQuota(p.quota.used,p.quota.limit,p.quota.used,p.estimatedCharacters)};
    }catch(e){this.publicError(e);}
  }
  async start(domain:string,id:string,input:{plan?:unknown;confirm?:unknown;maxEstimatedCharacters?:unknown}){
    if(input?.confirm!==true||typeof input.maxEstimatedCharacters!=='number'||!Number.isSafeInteger(input.maxEstimatedCharacters)||input.maxEstimatedCharacters<=0)throw new BadRequestException('Explicit paid batch confirmation and character estimate required.');
    if(!this.queue)throw new ConflictException({code:'BATCH_UNAVAILABLE',message:'BATCH_UNAVAILABLE'});
    try{
      const p=await this.prepare(domain,id,input.plan);
      if(p.estimatedCharacters>input.maxEstimatedCharacters)throw new BatchError('ESTIMATE_CHANGED');
      if(!usableQuota(p.quota.used,p.quota.limit,p.quota.used,p.estimatedCharacters))throw new BatchError('DEEPL_QUOTA_EXCEEDED');
      const batchId=randomUUID();
      await this.prisma.$transaction(async tx=>{
        // Same lock order as archive/restore. CAS also serializes against the one-field path and theme automation.
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${p.draft.shopId}),hashtext(${'workspace:THEME:'+id}))`;
        const archive=await tx.translationWorkspaceEvent.findFirst({where:{shopId:p.draft.shopId,kind:'THEME',workId:id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
        if(archive?.action==='ARCHIVE')throw new BatchError('BATCH_CHANGED');
        const prior=await tx.themeManualBatch.findUnique({where:{draftId:id}});
        if(prior&&batchActive.includes(prior.state))throw new BatchError('BATCH_CHANGED');
        const changed=await tx.themeTranslationDraft.updateMany({where:{id,shopId:p.draft.shopId,updatedAt:p.draft.updatedAt,status:p.draft.status},
          data:{status:'TRANSLATING'}});
        if(changed.count!==1)throw new BatchError('BATCH_CHANGED');
        if(prior)await tx.themeManualBatch.delete({where:{id:prior.id}});
        await tx.themeManualBatch.create({data:{id:batchId,draftId:id,state:'QUEUED',plan:json(p.entries),
          total:p.entries.length,estimatedCharacters:p.estimatedCharacters,quotaUsed:BigInt(p.quota.used),quotaLimit:BigInt(p.quota.limit)}});
      });
      // If redis's acknowledgement is lost, the DB remains the authority.
      // No automatic re-enqueue; recovery reconciles an orphaned QUEUED row.
      try{await this.queue.add('execute-manual-theme-batch',{id:batchId},{jobId:batchId,attempts:1,removeOnComplete:{age:86400,count:1000},removeOnFail:{age:86400,count:1000}});}
      catch{this.logger.warn('Batch admission acknowledgement uncertain: '+batchId);}
      return {id:batchId,state:'QUEUED',total:p.entries.length,estimatedCharacters:p.estimatedCharacters};
    }catch(e){this.publicError(e);}
  }
  async pause(domain:string,id:string,batchId:unknown){
    const draft=await this.owned(domain,id);
    if(typeof batchId!=='string')throw new BadRequestException('Invalid batch ID.');
    const result=await this.prisma.themeManualBatch.updateMany({where:{id:batchId,draftId:draft.id,state:{in:batchActive}},data:{pauseRequested:true}});
    return {changed:result.count===1};
  }
  async resetUncertain(domain:string,id:string,input:{key?:unknown;digest?:unknown;confirm?:unknown}){
    if(input?.confirm!==true||typeof input.key!=='string'||typeof input.digest!=='string')throw new BadRequestException('Explicit uncertain-charge acknowledgement required.');
    const draft=await this.owned(domain,id);
    return this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${draft.shopId}),hashtext(${'workspace:THEME:'+id}))`;
      const archive=await tx.translationWorkspaceEvent.findFirst({where:{shopId:draft.shopId,kind:'THEME',workId:id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
      if(archive?.action==='ARCHIVE')throw new ConflictException('Restore the archived draft first.');
      const live=await tx.themeTranslationDraft.findFirst({where:{id,shopId:draft.shopId,status:{in:activeDraft}}});
      if(!live)throw new ConflictException('Draft is busy.');
      const fields=fieldsOf(live);
      const item=fields.find(f=>f.key===input.key&&f.digest===input.digest&&f.manualBatchUncertain===true&&f.itemStatus==='FAILED');
      if(!item||typeof item.uncertainAt!=='string'||Date.now()-Date.parse(item.uncertainAt)<300_000||!Number.isFinite(Date.parse(item.uncertainAt)))
        throw new ConflictException({code:'UNCERTAIN_WAIT',message:'UNCERTAIN_WAIT'});
      // No provider call here. A new confirmed batch/single translation is still required.
      delete item.manualBatchUncertain;delete item.uncertainAt;delete item.errorCode;
      item.itemStatus='PENDING';delete item.errorMessage;
      const changed=await tx.themeTranslationDraft.updateMany({where:{id,shopId:live.shopId,status:live.status,updatedAt:live.updatedAt},data:{selectedFields:json(fields)}});
      if(changed.count!==1)throw new ConflictException('Draft changed.');
      return {changed:true};
    });
  }
  private async current(id:string){return this.prisma.themeManualBatch.findUnique({where:{id},include:{draft:{include:{shop:{select:{shopifyDomain:true,status:true}}}}}});}
  private async finish(id:string,state:EndState,code?:string){
    await this.prisma.$transaction(async tx=>{
      const b=await tx.themeManualBatch.findUnique({where:{id},include:{draft:true}});
      if(!b||!batchActive.includes(b.state))return;
      // Lock the batch row first. Any result commit uses the identical guard;
      // a stalled/failed worker cannot overwrite the terminal decision.
      const changed=await tx.themeManualBatch.updateMany({where:{id,state:b.state,updatedAt:b.updatedAt,phase:b.phase,currentKey:b.currentKey,completed:b.completed,pauseRequested:b.pauseRequested},data:{state,phase:null,errorCode:code??null,finishedAt:new Date()}});
      if(changed.count!==1)throw new Error('Batch state changed during reconciliation.');
      if(b.draft.status!=='TRANSLATING')throw new Error('Unexpected batch draft state.');
      const fields=fieldsOf(b.draft);
      if(state==='UNCERTAIN'&&b.currentKey&&b.phase==='TRANSLATION'){
        const f=fields.find(f=>f.key===b.currentKey);
        if(f&&!['PUBLISHED','APPROVED','NEEDS_REVIEW','VALIDATION_FAILED'].includes(f.itemStatus??'')){
          f.itemStatus='FAILED';f.manualBatchUncertain=true;f.uncertainAt=new Date().toISOString();
          f.errorCode=code??'PROVIDER_OUTCOME_UNKNOWN';f.errorMessage='Provider outcome uncertain. Verify usage; no automatic retry.';
        }
      }
      const saved=await tx.themeTranslationDraft.updateMany({where:{id:b.draftId,status:'TRANSLATING',updatedAt:b.draft.updatedAt},
        data:{selectedFields:json(fields),status:batchDraftStatus(fields)}});
      if(saved.count!==1)throw new Error('Batch draft changed during reconciliation.');
    });
  }
  private async process(id:string){
    const claimed=await this.prisma.themeManualBatch.updateMany({where:{id,state:'QUEUED'},data:{state:'RUNNING'}});
    if(claimed.count!==1)return; // duplicate deliveries must never enter provider execution
    try{
      while(true){
        const b=await this.current(id);
        if(!b||b.state!=='RUNNING')return;
        if(b.completed===b.total){await this.finish(id,'COMPLETED');return;}
        if(b.pauseRequested){await this.finish(id,'PAUSED');return;}
        if(b.draft.status!=='TRANSLATING'||b.draft.shop.status!=='ACTIVE')throw new BatchError('BATCH_CHANGED');
        const entry=entriesOf(b)[b.completed];
        if(!entry||!safeBatchPlan(b.draft.selectedFields).some(f=>f.key===entry.key&&f.digest===entry.digest))throw new BatchError('BATCH_CHANGED');
        const domain=b.draft.shop.shopifyDomain;
        const [field]=await this.verified(domain,b.draft,[entry]);
        const p=await this.payload(domain,b.draft,field);
        if(p.characters>entry.characters)throw new BatchError('ESTIMATE_CHANGED');
        const q=await this.quota(domain);
        if(!usableQuota(q.used,q.limit,Number(b.quotaUsed)+b.billedCharacters,p.characters))throw new BatchError('DEEPL_QUOTA_EXCEEDED');
        // Durable paid-call intent: the recovery path never retries this key automatically.
        const marked=await this.prisma.themeManualBatch.updateMany({where:{id,state:'RUNNING',pauseRequested:false,phase:null,completed:b.completed},
          data:{phase:'TRANSLATION',currentKey:entry.key}});
        if(marked.count!==1)continue;
        const item:BatchField&Verified={...fieldsOf(b.draft).find(f=>f.key===entry.key)!,...field};
        delete item.errorMessage;delete item.errorCode;
        let output;
        try{
          output=await this.providers.getProvider('DEEPL').translate({text:field.sourceValue,sourceLocale:b.draft.sourceLocale,targetLocale:b.draft.targetLocale,
            contentType:field.contentType,resourceType:b.draft.resourceType,fieldKey:field.key,glossaryRules:p.glossaryRules});
        }catch(e){
          if(e instanceof DeepLQuotaExceededError||e instanceof DeepLRateLimitError){
            await this.finish(id,'BLOCKED',e instanceof DeepLQuotaExceededError?'DEEPL_QUOTA_EXCEEDED':'DEEPL_RATE_LIMIT');return;
          }
          await this.finish(id,'UNCERTAIN',e instanceof Error&&/timed out|timeout/i.test(e.message)?'DEEPL_TIMEOUT':'PROVIDER_OUTCOME_UNKNOWN');return;
        }
        const validated=this.validator.validate({sourceValue:field.sourceValue,translatedValue:output.text,sourceLocale:b.draft.sourceLocale,targetLocale:b.draft.targetLocale,
          contentType:field.contentType,resourceType:b.draft.resourceType,fieldKey:field.key,glossaryRules:p.glossaryRules});
        Object.assign(item,{translatedValue:output.text,validationPassed:validated.passed,validationIssues:validated.issues,
          provider:output.provider,billedCharacters:output.billedCharacters,itemStatus:validated.passed?'NEEDS_REVIEW':'VALIDATION_FAILED',reviewRevision:randomUUID()});
        item.aiReviewEligibleRevision=item.reviewRevision;
        const billed=typeof output.billedCharacters==='number'&&Number.isSafeInteger(output.billedCharacters)&&output.billedCharacters>=0?output.billedCharacters:p.characters;
        await this.prisma.$transaction(async tx=>{
          const changed=await tx.themeManualBatch.updateMany({where:{id,state:'RUNNING',phase:'TRANSLATION',currentKey:entry.key,completed:b.completed},
            data:{completed:{increment:1},billedCharacters:{increment:billed},phase:validated.passed?'AI_REVIEW':null,currentKey:validated.passed?entry.key:null}});
          if(changed.count!==1)throw new Error('Batch no longer owns paid attempt.');
          const draft=await tx.themeTranslationDraft.findFirst({where:{id:b.draftId,shopId:b.draft.shopId,status:'TRANSLATING'}});
          if(!draft)throw new Error('Draft no longer locked.');
          const originals=fieldsOf(draft);
          if(originals.filter(f=>f.key===entry.key&&f.digest===entry.digest).length!==1)throw new Error('Field identity changed.');
          const next=originals.map(f=>f.key===entry.key&&f.digest===entry.digest?item:f);
          const saved=await tx.themeTranslationDraft.updateMany({where:{id:draft.id,status:'TRANSLATING',updatedAt:draft.updatedAt},data:{selectedFields:json(next)}});
          if(saved.count!==1)throw new Error('Could not persist translation.');
        });
        if(!validated.passed){await this.finish(id,'BLOCKED','VALIDATION_FAILED');return;}
        // AI review is optional, uses the existing opt-in and saved revision.
        // The text is durable BEFORE the paid review request.
        try{await this.ai.run(domain,b.draftId,{key:entry.key,revision:item.reviewRevision,automatic:true},id);}
        catch{await this.finish(id,'BLOCKED','AI_REVIEW_FAILED');return;}
        const cleared=await this.prisma.themeManualBatch.updateMany({where:{id,state:'RUNNING',phase:'AI_REVIEW',currentKey:entry.key},data:{phase:null,currentKey:null}});
        if(cleared.count!==1)return;
      }
    }catch(e){
      this.logger.warn('Manual batch stopped: '+id);
      const latest=await this.current(id);
      if(latest&&latest.state==='RUNNING'){
        const uncertain=latest.phase==='TRANSLATION';
        await this.finish(id,uncertain?'UNCERTAIN':'BLOCKED',uncertain?'PROVIDER_OUTCOME_UNKNOWN':e instanceof BatchError?e.code:latest.phase==='AI_REVIEW'?'AI_REVIEW_FAILED':'BATCH_UNAVAILABLE');
      }
    }
  }
  private async recover(){
    if(!this.queue||this.recovering)return;
    this.recovering=true;
    try{
      const rows=await this.prisma.themeManualBatch.findMany({where:{state:{in:batchActive},updatedAt:{lt:new Date(Date.now()-30_000)}},take:100,orderBy:{updatedAt:'asc'}});
      for(const row of rows){
        try{
          const job=await this.queue.getJob(row.id);
          const state=job?await job.getState():'unknown';
          if(!['failed','completed','unknown'].includes(state))continue;
          // A lost queue entry/lease is ambiguous. Do not retry an admitted paid call.
          // Wait conservatively for an old worker's bounded external call before unlocking.
          if(row.state==='RUNNING'&&Date.now()-row.updatedAt.getTime()<300_000)continue;
          await this.finish(row.id,row.phase==='TRANSLATION'?'UNCERTAIN':'BLOCKED',row.phase==='TRANSLATION'?'PROVIDER_OUTCOME_UNKNOWN':row.phase==='AI_REVIEW'?'AI_REVIEW_FAILED':'WORKER_INTERRUPTED');
        }catch{this.logger.warn('Batch reconciliation deferred: '+row.id);}
      }
    }catch{this.logger.warn('Batch recovery unavailable.');}finally{this.recovering=false;}
  }
}

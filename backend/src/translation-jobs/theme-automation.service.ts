import { Injectable, Logger, Optional } from '@nestjs/common';
import { ThemeAiReviewService } from './theme-ai-review.service.js';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { lockTranslationScope } from '../translation-coordination/translation-scope-lock.js';
import { TranslationProviderRegistryService } from '../translation-engine/translation-provider-registry.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { GlossaryService } from '../glossary/glossary.service.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';
import { parseThemeResourceId, themeCategory } from './theme-resource-identity.js';

type Candidate = {resourceGid:string;key:string;digest:string;characters:number};
type Verified = {key:string;digest:string;sourceValue:string;contentType:'TEXT'|'HTML'};
type Scan = {themeId:string;resources:number;missing:number;outdated:number;excluded:number;unknown:number;candidates:Candidate[]};
type Field = {key:string;digest:string;itemStatus?:string;publicationClaim?:unknown;automationAttemptId?:string;[key:string]:unknown};
const idle=['DRAFT','NEEDS_REVIEW','PARTIAL_REVIEW','APPROVED','PUBLISHED'];
const json=(v:unknown)=>v as Prisma.InputJsonValue;
const statusFor=(fields:Field[])=>fields.every(f=>['NEEDS_REVIEW','APPROVED','PUBLISHED','DISCARDED','OBSOLETE'].includes(f.itemStatus??''))?'NEEDS_REVIEW':'PARTIAL_REVIEW';

export function validAutomationCandidate(c:Candidate,themeId:string):boolean{
  return !!c&&typeof c.resourceGid==='string'&&parseThemeResourceId(c.resourceGid)?.themeId===themeId&&
    typeof c.key==='string'&&c.key.length>0&&c.key.length<=300&&typeof c.digest==='string'&&c.digest.length>0&&c.digest.length<=256&&
    Number.isInteger(c.characters)&&c.characters>0&&c.characters<=2000;
}
export function themeBudget(daily:number,perRun:number,previous:number,current:number,items:number,characters:number){
  return items<10&&characters>0&&characters<=2000&&previous+characters<=daily&&current+characters<=perRun;
}
function verifiedField(field:Verified,c:Candidate){
  return field&&field.key===c.key&&field.digest===c.digest&&typeof field.sourceValue==='string'&&field.sourceValue.trim()&&
    field.sourceValue.length===c.characters&&['TEXT','HTML'].includes(field.contentType)&&
    !/^\s*(?:shopify:\/\/|https?:\/\/|gid:\/\/|mailto:|tel:)/i.test(field.sourceValue)&&
    !/<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(field.sourceValue)&&
    !/\{[%{][\s\S]*?[%}]\}/.test(field.sourceValue)&&
    !(/^\s*[\[{]/.test(field.sourceValue)&&/"(?:type|children|blocks)"\s*:/.test(field.sourceValue));
}
@Injectable()
export class ThemeAutomationService {
  private readonly logger=new Logger(ThemeAutomationService.name);
  constructor(private readonly prisma:PrismaService,private readonly config:ConfigService,
    private readonly providers:TranslationProviderRegistryService,private readonly validator:TranslationValidatorService,
    private readonly glossary:GlossaryService,private readonly drafts:ThemeTranslationDraftsService,
    @Optional() private readonly aiReview?:ThemeAiReviewService){}
  private async gateway(domain:string,themeId:string,intent:string,extra:Record<string,unknown>={},timeout=60_000):Promise<any>{
    const secret=this.config.get<string>('ACA_LOCALE_INTERNAL_SECRET');
    if(!secret||this.config.get('ACA_LOCALE_WEB_INTERNAL_URL')!=='http://web:3000')throw new Error('Internal theme gateway unavailable.');
    const res=await fetch('http://web:3000/internal/shopify/theme-automation',{method:'POST',
      headers:{'Content-Type':'application/json','X-ACA-Locale-Internal-Secret':secret},
      body:JSON.stringify({shopifyDomain:domain,themeId,targetLocale:'en',intent,...extra}),signal:AbortSignal.timeout(timeout)});
    if(!res.ok)throw new Error('Theme gateway rejected the selected theme or field (HTTP '+res.status+').');
    return res.json();
  }
  async assertTheme(domain:string,themeId:string){const result=await this.gateway(domain,themeId,'identity');if(result.themeId!==themeId)throw new Error('Wrong theme identity.');}
  async scan(domain:string,themeId:string,runId:string,timeout:number):Promise<Scan>{
    const scan=await this.gateway(domain,themeId,'scan',{},timeout) as Scan;
    if(scan.themeId!==themeId||![scan.resources,scan.missing,scan.outdated,scan.excluded,scan.unknown].every(n=>Number.isSafeInteger(n)&&n>=0)||
      !Array.isArray(scan.candidates)||scan.candidates.length>10000||scan.candidates.some(c=>!validAutomationCandidate(c,themeId))||
      new Set(scan.candidates.map(c=>JSON.stringify([c.resourceGid,c.key]))).size!==scan.candidates.length)throw new Error('Invalid/incomplete theme scan.');
    const {candidates,...summary}=scan;
    await this.prisma.automationRun.update({where:{id:runId},data:{themeSummary:json({...summary,eligibleMissing:candidates.length})}});
    return scan;
  }
  private async policy(tx:Prisma.TransactionClient,shopId:string,runId:string,themeId:string,lease:Date){
    if(lease.getTime()<Date.now()+60_000)return null;
    const run=await tx.automationRun.findFirst({where:{id:runId,shopId,themeId,status:'RUNNING',targetLocale:'en'}});
    if(!run)return null;
    return tx.automationPolicy.findFirst({where:{shopId,themeAutomationThemeId:themeId,lockedUntil:lease,enabled:true,mode:'DEEPL',
      targetLocale:'en',autoPublish:false,shop:{status:'ACTIVE',sourceLocale:'it'}}});
  }
  async translate(domain:string,shopId:string,runId:string,themeId:string,lease:Date,scan:Scan){
    if(!await this.policy(this.prisma,shopId,runId,themeId,lease))return;
    // Use the canonical draft index only for prefiltering; the transaction rechecks it.
    const index=await this.drafts.index(domain,themeId,'en');
    const byGid=new Map(index.map(row=>[row.resourceGid,row]));
    let failures=0, verified=0;
    for(const c of scan.candidates){
      if(!await this.policy(this.prisma,shopId,runId,themeId,lease))break;
      const draft=byGid.get(c.resourceGid);
      if(draft&&(draft.archived||!idle.includes(draft.status)||draft.fields.length>=1000||draft.fields.some(f=>f.key===c.key)))continue;
      if(++verified>100)break; // bound individual verification calls per run
      const response=await this.gateway(domain,themeId,'verify',{resourceGid:c.resourceGid,key:c.key,digest:c.digest});
      if(!response.field)continue; // digest/target changed since scan
      const field=response.field as Verified;
      if(!verifiedField(field,c))throw new Error('Invalid full source attestation.');
      const reservation=await this.reserve(shopId,runId,themeId,lease,c,field);
      if(reservation==='STOP')break;
      if(!reservation)continue;
      const item:Field={...field,itemStatus:'FAILED',creationOrigin:'AUTOMATIC',automationRunId:runId,automationAttemptId:reservation.id};
      try{
        const rules=await this.glossary.resolveRulesForText(domain,'it','en',field.sourceValue);
        // Verify current theme identity and persisted opt-in directly before the paid call.
        const fresh=await this.gateway(domain,themeId,'verify',{resourceGid:c.resourceGid,key:c.key,digest:c.digest});
        if(!verifiedField(fresh.field,c)||fresh.field.sourceValue!==field.sourceValue||fresh.field.contentType!==field.contentType)
          throw new Error('Shopify source or translation changed before provider call.');
        if(!await this.policy(this.prisma,shopId,runId,themeId,lease))throw new Error('Automation stopped before provider call.');
        const output=await this.providers.getProvider('DEEPL').translate({text:field.sourceValue,sourceLocale:'it',targetLocale:'en',
          contentType:field.contentType,resourceType:themeCategory(c.resourceGid)!,fieldKey:c.key,glossaryRules:rules});
        const validated=this.validator.validate({sourceValue:field.sourceValue,translatedValue:output.text,
          sourceLocale:'it',targetLocale:'en',contentType:field.contentType,resourceType:themeCategory(c.resourceGid)!,fieldKey:c.key,glossaryRules:rules});
        Object.assign(item,{translatedValue:output.text,provider:output.provider,billedCharacters:output.billedCharacters,
          validationPassed:validated.passed,validationIssues:validated.issues,itemStatus:validated.passed?'NEEDS_REVIEW':'VALIDATION_FAILED',reviewRevision:randomUUID()});
        item.aiReviewEligibleRevision=item.reviewRevision;
      }catch(e){failures++;item.errorMessage=e instanceof Error?e.message.slice(0,400):'Provider failed.';}
      await this.finish(reservation.id,shopId,item);
      // Keep scheduler lease safety: never start a review near lease expiry.
      // Fields deferred here can be analyzed when Review is first opened.
      if(this.aiReview && item.itemStatus==='NEEDS_REVIEW' && typeof item.reviewRevision==='string' &&
        lease.getTime()>Date.now()+240_000 && await this.policy(this.prisma,shopId,runId,themeId,lease)) {
        try { await this.aiReview.run(domain,reservation.draftId,{key:item.key,revision:item.reviewRevision,automatic:true}); }
        catch { this.logger.warn('Theme AI review deferred or failed; translation retained.'); }
      }
      if(failures)break; // no retry storm following ambiguous provider failure
    }
    if(failures)throw new Error('Theme translation stopped after a failed attempt; inspect the linked draft in Jobs.');
  }
  private async reserve(shopId:string,runId:string,themeId:string,lease:Date,c:Candidate,field:Verified){
    return this.prisma.$transaction(async tx=>{
      // Serialize against archive/restore before taking the shared admission
      // lock; this is also the lock order used by workspace discard.
      const prior=await tx.themeTranslationDraft.findUnique({where:{shopId_targetLocale_resourceGid:{shopId,targetLocale:'en',resourceGid:c.resourceGid}},select:{id:true}});
      if(prior)await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${shopId}),hashtext(${'workspace:THEME:'+prior.id}))`;
      await lockTranslationScope(tx,shopId,'en');
      const p=await this.policy(tx,shopId,runId,themeId,lease);if(!p)return 'STOP' as const;
      const previous=await tx.translationJobItem.findMany({where:{job:{shopId,targetLocale:'en',automationKey:{startsWith:'DEEPL_SCAN:'},
        createdAt:{gte:new Date(Date.now()-86400000)}}},select:{sourceValue:true,job:{select:{automationKey:true}}}});
      const attempts=await tx.themeAutomationAttempt.findMany({where:{shopId,targetLocale:'en',OR:[{createdAt:{gte:new Date(Date.now()-86400000)}},{runId}]},select:{characters:true,runId:true}});
      const standard=previous.filter(i=>i.job.automationKey==='DEEPL_SCAN:'+runId);
      const current=attempts.filter(a=>a.runId===runId);
      const daily=previous.reduce((n,i)=>n+i.sourceValue.length,0)+attempts.reduce((n,a)=>n+a.characters,0);
      const perRun=standard.reduce((n,i)=>n+i.sourceValue.length,0)+current.reduce((n,a)=>n+a.characters,0);
      if(standard.length+current.length>=10||daily>=p.deeplDailyCharacterLimit||perRun>=p.deeplPerRunCharacterLimit)return 'STOP' as const;
      if(!themeBudget(p.deeplDailyCharacterLimit,p.deeplPerRunCharacterLimit,daily,perRun,standard.length+current.length,c.characters))return null;
      const existing=await tx.themeTranslationDraft.findUnique({where:{shopId_targetLocale_resourceGid:{shopId,targetLocale:'en',resourceGid:c.resourceGid}}});
      const fields=(existing?.selectedFields??[]) as unknown as Field[];
      if(existing){
        if(prior?.id!==existing.id)return null;
        if(existing.themeId!==themeId||existing.sourceLocale!=='it'||existing.resourceType!==themeCategory(c.resourceGid)||!idle.includes(existing.status)||
          !Array.isArray(fields)||fields.length>=1000||fields.some(f=>!f||typeof f.key!=='string'||typeof f.digest!=='string'||f.publicationClaim||f.key===c.key))return null;
        const archive=await tx.translationWorkspaceEvent.findFirst({where:{shopId,kind:'THEME',workId:existing.id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
        if(archive?.action==='ARCHIVE')return null;
      }
      const id=randomUUID();
      const item={...field,itemStatus:'PENDING',creationOrigin:'AUTOMATIC',automationRunId:runId,automationAttemptId:id};
      const next=[...fields,item];
      let draftId:string;
      if(existing){
        draftId=existing.id;
        const result=await tx.themeTranslationDraft.updateMany({where:{id:draftId,shopId,status:existing.status,updatedAt:existing.updatedAt},
          data:{selectedFields:json(next),status:'TRANSLATING'}});
        if(result.count!==1)return null;
      }else{
        const draft=await tx.themeTranslationDraft.create({data:{shopId,themeId,resourceGid:c.resourceGid,resourceType:themeCategory(c.resourceGid)!,
          sourceLocale:'it',targetLocale:'en',selectedFields:json(next),status:'TRANSLATING'}});
        draftId=draft.id;
      }
      return tx.themeAutomationAttempt.create({data:{id,shopId,runId,draftId,resourceGid:c.resourceGid,fieldKey:c.key,sourceDigest:c.digest,targetLocale:'en',characters:c.characters}});
    });
  }
  private async finish(id:string,shopId:string,item:Field,recovery=false){
    await this.prisma.$transaction(async tx=>{
      await lockTranslationScope(tx,shopId,'en');
      const attempt=await tx.themeAutomationAttempt.findFirst({where:{id,shopId,status:'RESERVED'}});
      if(!attempt)return;
      const draft=await tx.themeTranslationDraft.findFirst({where:{id:attempt.draftId,shopId,status:'TRANSLATING'}});
      if(!draft||!Array.isArray(draft.selectedFields))throw new Error('Reserved theme draft no longer available.');
      const fields=draft.selectedFields as unknown as Field[];
      const original=fields.find(f=>f.key===attempt.fieldKey&&f.digest===attempt.sourceDigest&&f.automationAttemptId===id&&f.itemStatus==='PENDING');
      if(!original)throw new Error('Reserved theme field no longer available.');
      const next=fields.map(f=>f===original?{...f,...item}:f);
      const changed=await tx.themeTranslationDraft.updateMany({where:{id:draft.id,shopId,status:'TRANSLATING',updatedAt:draft.updatedAt},data:{selectedFields:json(next),status:statusFor(next)}});
      if(changed.count!==1)throw new Error('Theme draft changed during translation.');
      await tx.themeAutomationAttempt.update({where:{id},data:{status:recovery?'UNKNOWN':item.itemStatus??'FAILED',finishedAt:new Date()}});
    });
  }
  async recoverExpired(){
    const attempts=await this.prisma.themeAutomationAttempt.findMany({where:{status:'RESERVED',run:{status:'FAILED'}},take:100});
    for(const attempt of attempts){
      try{await this.finish(attempt.id,attempt.shopId,{key:attempt.fieldKey,digest:attempt.sourceDigest,itemStatus:'FAILED',
        errorMessage:'Interrupted automation; provider outcome unknown. Review manually; no automatic retry.'},true);}
      catch(e){this.logger.error('Cannot reconcile interrupted theme attempt '+attempt.id);}
    }
  }
}

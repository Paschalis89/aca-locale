import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { GlossaryService } from '../glossary/glossary.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { AiTranslationReviewerService } from '../translation-review/ai-translation-reviewer.service.js';
import { checkCorrection, isReviewableValidation } from '../translation-review/contextual-review.js';
import { estimateUsageCost, type UsagePricingRule } from '../translation-usage/translation-usage-cost.js';
import type { AiTranslationReviewResult } from '../translation-review/ai-translation-review.types.js';

type Field = Record<string, unknown> & { key:string; sourceValue:string; translatedValue:string; reviewRevision?:string; contentType?:string; itemStatus?:string };
const idle = ['DRAFT','PARTIAL_REVIEW','NEEDS_REVIEW','APPROVED','PUBLISHED'];

/** Explicitly requested one-field review, using the same contextual reviewer as standard jobs.
 * Never changes the candidate or status of a proposal; never makes a Shopify write.
 */
@Injectable()
export class ThemeAiReviewService {
  constructor(private readonly prisma:PrismaService, private readonly glossary:GlossaryService,
    private readonly validator:TranslationValidatorService, private readonly reviewer:AiTranslationReviewerService) {}

  async run(shopDomain:string,id:string,input:{key?:unknown;revision?:unknown;confirm?:unknown;automatic?:unknown;onOpen?:unknown}, batchId?:string) {
    const automatic=input?.automatic===true;
    if((!automatic&&input?.confirm!==true)||typeof input.key!=='string'||input.key.length>300||
      (input.revision!==null&&typeof input.revision!=='string')) throw new BadRequestException('Explicit AI review confirmation and current revision required.');
    const shop=await this.prisma.shop.findUnique({where:{shopifyDomain:shopDomain},include:{aiConfiguration:true,settings:true}});
    if(!shop)throw new NotFoundException('Shop not found.');
    if(automatic && (shop.status!=='ACTIVE' || !shop.settings?.enableThemeAiReview)) return null;
    const provider=shop.aiConfiguration?.reviewProvider;
    const model=shop.aiConfiguration?.reviewModel;
    if(!provider||!['OPENAI','ANTHROPIC','GOOGLE'].includes(provider)||!model)throw new BadRequestException('Configure a supported AI review provider and model first.');
    const draft=await this.prisma.themeTranslationDraft.findFirst({where:{id,shopId:shop.id}});
    if(!draft||!Array.isArray(draft.selectedFields))throw new NotFoundException('Draft unavailable.');
    if(!idle.includes(draft.status)){
      const owner=batchId&&automatic&&draft.status==='TRANSLATING'?await this.prisma.themeManualBatch.findFirst({where:{id:batchId,draftId:id,state:'RUNNING',phase:'AI_REVIEW',currentKey:input.key}}):null;
      if(!owner)throw new ConflictException('Draft is busy.');
    }
    const archive=await this.prisma.translationWorkspaceEvent.findFirst({where:{shopId:shop.id,kind:'THEME',workId:id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
    if(archive?.action==='ARCHIVE')throw new ConflictException('Restore the archived draft first.');
    const fields=draft.selectedFields as unknown as Field[];
    const item=fields.find(f=>f.key===input.key);
    if(!item||!['NEEDS_REVIEW','VALIDATION_FAILED'].includes(item.itemStatus??'')||(item.reviewRevision??null)!==input.revision||
      typeof item.sourceValue!=='string'||typeof item.translatedValue!=='string'||!item.sourceValue.trim()||!item.translatedValue.trim()||
      item.sourceValue.length>25000||item.translatedValue.length>25000||fields.some(f=>f.publicationClaim))
      throw new ConflictException('The selected field cannot be reviewed or has changed.');
    const newlyTranslated=typeof item.reviewRevision==='string' && item.aiReviewEligibleRevision===item.reviewRevision;
    if(automatic && input.onOpen===true && !newlyTranslated && !shop.settings?.aiReviewOnOpen) return null;
    // Opening an existing saved report (including older discarded history)
    // is a read operation, not a new paid request.
    if (automatic && input.onOpen===true && (item.aiReview ||
        (Array.isArray(item.discardHistory) && item.discardHistory.some(entry=>entry?.aiReview)))) return null;
    // Auto attempts are once per saved field revision. Explicit manual reruns
    // are still available, even after a provider failure.
    if(automatic && (item.aiAutoAttemptRevision === (item.reviewRevision??null) ||
      (item.aiReview && (item.aiReview as {revision?:unknown}).revision === (item.reviewRevision??null)))) return null;
    const glossaryRules=await this.glossary.resolveRulesForText(shopDomain,draft.sourceLocale,draft.targetLocale,item.sourceValue);
    const reviewInput={sourceValue:item.sourceValue,translatedValue:item.translatedValue,
      sourceLocale:draft.sourceLocale,targetLocale:draft.targetLocale,resourceType:draft.resourceType,fieldKey:item.key,
      contentType:item.contentType??'TEXT',provider:provider as 'OPENAI'|'ANTHROPIC'|'GOOGLE',model,glossaryRules};
    if(!isReviewableValidation(this.validator.validate(reviewInput)))throw new BadRequestException('Resolve structural, numeric or conflicting-rule errors before AI review.');
    const previousClaim=typeof item.aiReviewClaimAt==='string'?Date.parse(item.aiReviewClaimAt):0;
    if(Number.isFinite(previousClaim)&&Date.now()-previousClaim<4*60_000)
      throw new ConflictException('AI review is already in progress. Refresh before retrying.');
    if(automatic) item.aiAutoAttemptRevision=item.reviewRevision??null;
    const claimAt=new Date();
    item.aiReviewClaimAt=claimAt.toISOString();
    const claimed=await this.prisma.themeTranslationDraft.updateMany({where:{id,shopId:shop.id,updatedAt:draft.updatedAt,status:draft.status,...(automatic?{shop:{is:{status:'ACTIVE',settings:{is:{enableThemeAiReview:true,...(input.onOpen===true&&!newlyTranslated?{aiReviewOnOpen:true}:{})}}}}}: {})},data:{updatedAt:claimAt,selectedFields:fields as unknown as Prisma.InputJsonValue}});
    if(claimed.count!==1)throw new ConflictException('Draft changed. Reload before reviewing.');
    const previousReport=item.aiReview;
    let result:AiTranslationReviewResult|undefined;
    let ledgerRecorded=false;
    try {
      result=await this.reviewer.review(reviewInput);
      await this.recordUsage(shop.id,provider,model,result);
      ledgerRecorded=true;
      const liveRules=await this.glossary.resolveRulesForText(shopDomain,draft.sourceLocale,draft.targetLocale,item.sourceValue);
      const changed=JSON.stringify(liveRules)!==JSON.stringify(glossaryRules);
      const proposed=result.suggestedTranslation;
      const correction=checkCorrection(item.translatedValue,proposed,result.suggestedScore,
        proposed&&proposed.length<=25000&&!changed?this.validator.validate({...reviewInput,translatedValue:proposed,glossaryRules:liveRules}):null);
      const aiReview={revision:item.reviewRevision??null,reviewedAt:new Date().toISOString(),provider,model,
        score:result.score,issues:result.issues,context:result.context,correction,automatic,
        rulesChanged:changed,suggestedTranslation:correction.state==='VALIDATED'&&!changed?proposed:null};
      item.aiReview=aiReview;
      delete item.aiAutoError;
      delete item.aiReviewClaimAt;
      // Preserve source, translation, approval and publication states.
      const saved=await this.prisma.themeTranslationDraft.updateMany({where:{id,shopId:shop.id,status:draft.status,updatedAt:claimAt},
        data:{selectedFields:fields as unknown as Prisma.InputJsonValue,status:draft.status}});
      if(saved.count!==1)throw new ConflictException('Draft changed during AI review. No suggestion saved.');
      return aiReview;
    } catch(error) {
      try {
        if(!ledgerRecorded && !result)await this.recordUsage(shop.id,provider,model,undefined,error);
      } finally {
        delete item.aiReviewClaimAt;
        if(previousReport===undefined)delete item.aiReview;else item.aiReview=previousReport;
        if(automatic) item.aiAutoError='AI_REVIEW_FAILED';
        await this.prisma.themeTranslationDraft.updateMany({where:{id,shopId:shop.id,status:draft.status,updatedAt:claimAt},data:{status:draft.status,selectedFields:fields as unknown as Prisma.InputJsonValue}});
      }
      throw error;
    }
  }

  private async recordUsage(shopId:string,provider:string,model:string,result?:AiTranslationReviewResult,error?:unknown) {
    // Match standard review accounting. A missing pricing rule is not a zero cost.
    let pricing: {rules:Record<string,UsagePricingRule>;version:string}|undefined;
    try {const profile=await this.prisma.usagePricingProfile.findUnique({where:{shopId},select:{rules:true,version:true}});
      if(profile)pricing={rules:profile.rules as unknown as Record<string,UsagePricingRule>,version:String(profile.version)};
    } catch { /* still record token counts */ }
    const cost=result?estimateUsageCost({provider,model,inputTokens:result.inputTokens,outputTokens:result.outputTokens},pricing):
      {estimatedCostMicrousd:null,pricingKey:null,pricingVersion:pricing?.version??null};
    await this.prisma.translationUsageEvent.create({data:{shopId,stage:'AI_REVIEW',provider,model,
      success:!!result,usageKnown:!!result,billedCharacters:0,inputTokens:result?.inputTokens??0,outputTokens:result?.outputTokens??0,
      ...cost,errorMessage:error instanceof Error?error.message.slice(0,400):null}});
  }
}

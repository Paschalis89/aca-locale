import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { TranslationProviderRegistryService } from '../translation-engine/translation-provider-registry.service.js';
import { guidedGlossaryReview, verifySavedGlossaryExceptions } from '../translation-validation/guided-glossary-review.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { reviewGlossaryMarks } from '../translation-validation/review-glossary-marks.js';
import { verifyThemeRecovery } from './theme-source-recovery.js';
import { verifyDiscardedReopenProof } from './discarded-reopen-proof.js';
import { ThemeAiReviewService } from './theme-ai-review.service.js';
import { GlossaryService } from '../glossary/glossary.service.js';

type DraftField = {
  key: string;
  digest: string;
  sourceVerifiedAt?:string;
  archivedFieldAt?:string;
  archivedFieldStatus?:string;
  archivedFieldBy?:string;
  sourceChangedOnReopen?:boolean;
  manualBatchUncertain?:boolean;
  sourceValue?: string;
  translatedValue?: string;
  contentType?: string;
  itemStatus?: string;
  validationPassed?: boolean;
  validationIssues?: unknown;
  provider?: string;
  billedCharacters?: number;
  errorMessage?: string;
  reviewedAt?: string;
  reviewNote?: string;
  discardNote?: string;
  aiReview?: unknown;
  aiReviewEligibleRevision?:string;
  discardHistory?: Array<{value:string;status:string;note?:string;reviewedAt?:string;reopenedAt:string;actorId?:string;aiReview?:unknown;validationIssues?:unknown}>;
  publishedAt?: string;
  reviewRevision?: string;
  expectedTargetDigest?: string;
  revisionHistory?: Array<{ value: string; status: string; reviewedAt?: string; publishedAt?: string; reopenedAt: string; sourceKey?:string; sourceDigest?:string; sourceValue?:string; contentType?:string; sourceChanged?:boolean; aiReview?:unknown; reviewNote?:string; provider?: string; validationPassed?: boolean; validationIssues?: unknown }>;
  publicationClaim?: { token: string; previousStatus: string };
};
const idleDrafts = ['DRAFT', 'NEEDS_REVIEW', 'PARTIAL_REVIEW', 'APPROVED', 'PUBLISHED'];
const hashValue = (value: string) => createHash('sha256').update(value).digest('hex');
const isEditable = (item: DraftField) => ['NEEDS_REVIEW', 'VALIDATION_FAILED'].includes(item.itemStatus ?? '');

type VerifiedSource = { key: string; digest: string; sourceValue: string; contentType: 'HTML' | 'TEXT' };

/**
 * R4.7C: deliberately NOT a TranslationJob/BullMQ worker.
 * Only one Shopify-attested, freshly-read field is translated per explicit click.
 * No Shopify writes or publication routes exist in this service.
 */
@Injectable()
export class ThemeDraftTranslationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly providers: TranslationProviderRegistryService,
    private readonly validator: TranslationValidatorService,
    private readonly glossary: GlossaryService,
    @Optional() private readonly aiReview?: ThemeAiReviewService,
  ) {}

  private async ownedDraft(shopDomain: string, id: string) {
    const shop = await this.prisma.shop.findUnique({
      where: { shopifyDomain: shopDomain }, select: { id: true },
    });
    if (!shop) throw new NotFoundException('Shop not found.');
    const draft = await this.prisma.themeTranslationDraft.findFirst({
      where: { id, shopId: shop.id },
    });
    if (!draft) throw new NotFoundException('Theme draft not found.');
    return draft;
  }

  private asFields(value: unknown): DraftField[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > 1000 ||
      value.some(x => !x || typeof x !== 'object' || typeof x.key !== 'string' || typeof x.digest !== 'string')) {
      throw new ConflictException('Corrupted theme draft fields.');
    }
    return value as DraftField[];
  }

  private verifyGatewayAttestation(shopDomain: string, draftId: string, field: VerifiedSource,
      timestamp: string | undefined, signature: string | undefined) {
    const secret = this.config.get<string>('SHOPIFY_API_SECRET');
    const at = Number(timestamp);
    if (!secret || !Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 60_000 ||
      !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new ForbiddenException('Missing or expired Shopify source attestation.');
    }
    const signedBody = JSON.stringify({ draftId, field });
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}\n${shopDomain}\n${signedBody}`).digest();
    const received = Buffer.from(signature, 'hex');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new ForbiddenException('Invalid Shopify source attestation.');
    }
  }

  async translateNext(shopDomain: string, id: string, payload: unknown,
      timestamp?: string, signature?: string) {
    const draft = await this.ownedDraft(shopDomain, id);
    if (!['DRAFT', 'PARTIAL_REVIEW'].includes(draft.status)) {
      throw new ConflictException('Draft is not available for a new translation.');
    }
    const field = (payload as { field?: VerifiedSource } | null)?.field;
    if (!field || typeof field !== 'object' || typeof field.key !== 'string' ||
      typeof field.digest !== 'string' || typeof field.sourceValue !== 'string' ||
      !['TEXT', 'HTML'].includes(field.contentType) || field.sourceValue.length > 25_000 ||
      !field.sourceValue.trim() || !field.digest.trim()) {
      throw new BadRequestException('Invalid verified Shopify source.');
    }
    this.verifyGatewayAttestation(shopDomain, id, field, timestamp, signature);
    const fields = this.asFields(draft.selectedFields);
    const next = fields.filter(f => !f.manualBatchUncertain && f.itemStatus !== 'DISCARDED' && f.itemStatus !== 'REJECTED' && f.itemStatus !== 'OBSOLETE').find(f => !['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED'].includes(f.itemStatus ?? ''));
    if (!next) throw new ConflictException('All fields have already been translated.');
    if (next.key !== field.key || next.digest !== field.digest) {
      throw new ConflictException('Wrong field or stale Shopify digest.');
    }
    // Fail-closed on structural, script and technical source fields.
    if (/^\s*(?:shopify:\/\/|https?:\/\/)/i.test(field.sourceValue) ||
      /<\s*(?:script|style|iframe)\b/i.test(field.sourceValue) ||
      /\{[%{][\s\S]*?[%}]\}/.test(field.sourceValue) ||
      /^\s*[\[{]/.test(field.sourceValue) && /"(?:type|children|blocks)"\s*:/.test(field.sourceValue)) {
      throw new BadRequestException('Technical, Liquid or structured content must not be sent to DeepL.');
    }
    const claimed = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt, status: { in: ['DRAFT', 'PARTIAL_REVIEW'] } },
      data: { status: 'TRANSLATING' },
    });
    if (claimed.count !== 1) throw new ConflictException('Draft is being translated elsewhere.');
    const selected = fields.map(f => ({ ...f }));
    const item = selected.find(f => f.key === field.key)!;
    item.sourceValue = field.sourceValue;
    item.contentType = field.contentType;
    item.errorMessage = undefined;
    try {
      const glossaryRules = await this.glossary.resolveRulesForText(shopDomain, draft.sourceLocale,
        draft.targetLocale, field.sourceValue);
      const output = await this.providers.getProvider('DEEPL').translate({
        text: field.sourceValue, sourceLocale: draft.sourceLocale,
        targetLocale: draft.targetLocale, contentType: field.contentType,
        resourceType: draft.resourceType, fieldKey: field.key, glossaryRules,
      });
      const result = this.validator.validate({
        sourceValue: field.sourceValue, translatedValue: output.text,
        sourceLocale: draft.sourceLocale, targetLocale: draft.targetLocale,
        contentType: field.contentType, resourceType: draft.resourceType, fieldKey: field.key, glossaryRules,
      });
      item.translatedValue = output.text;
      item.validationPassed = result.passed;
      item.validationIssues = result.issues;
      item.provider = output.provider;
      item.billedCharacters = output.billedCharacters;
      item.itemStatus = result.passed ? 'NEEDS_REVIEW' : 'VALIDATION_FAILED';
      item.reviewRevision = randomUUID();
      item.aiReviewEligibleRevision=item.reviewRevision;
    } catch (error) {
      item.itemStatus = 'FAILED';
      item.errorMessage = error instanceof Error ? error.message.slice(0, 400) : 'Translation provider failed';
    }
    const allTranslated = selected.every(f => ['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED', 'DISCARDED', 'OBSOLETE'].includes(f.itemStatus ?? ''));
    const saved = await this.prisma.themeTranslationDraft.update({
      where: { id: draft.id },
      data: { selectedFields: selected as unknown as Prisma.InputJsonValue,
        status: allTranslated ? 'NEEDS_REVIEW' : 'PARTIAL_REVIEW' },
      select: { id: true, themeId: true, targetLocale: true, status: true, selectedFields: true },
    });
    if (this.aiReview && item.itemStatus==='NEEDS_REVIEW' && item.reviewRevision) {
      try {
        const report=await this.aiReview.run(shopDomain,draft.id,{key:item.key,revision:item.reviewRevision,automatic:true});
        if(report) return {...saved,selectedFields:selected.map(f=>f.key===item.key?{...f,aiReview:report}:f)};
      } catch { /* Translation is retained, no automatic retry or publication. */ }
    }
    return saved;
  }

  private async checkCandidate(shopDomain: string, draft: { id:string; updatedAt:Date; sourceLocale: string; targetLocale: string; resourceType: string }, item: DraftField, value: unknown, exceptions?:unknown, reviewerId?:string, forPublication=false) {
    if (typeof item.sourceValue !== 'string' || !item.sourceValue.trim() ||
        !['TEXT', 'HTML'].includes(item.contentType ?? '') ||
        typeof value !== 'string' || !value.trim() || value.length > 25_000) {
      throw new ConflictException('Only validated translations can be reviewed. A stored source and non-empty candidate are required.');
    }
    const rules = await this.glossary.resolveRulesForText(shopDomain, draft.sourceLocale, draft.targetLocale, item.sourceValue);
    const input = {
      sourceValue: item.sourceValue, translatedValue: value, sourceLocale: draft.sourceLocale,
      targetLocale: draft.targetLocale, contentType: item.contentType, resourceType: draft.resourceType,
      fieldKey: item.key, glossaryRules: rules, includeGuidance:true,
    };
    const result=this.validator.validate(input);
    const identity=JSON.stringify(['theme',shopDomain,draft.id,item.key]);
    const validation=forPublication?verifySavedGlossaryExceptions(input,result,identity,item.validationIssues):
      guidedGlossaryReview(input,result,JSON.stringify(['theme',shopDomain,draft.id,item.key,item.reviewRevision,draft.updatedAt,reviewerId??null]),exceptions,reviewerId,identity);
    // Preserve the existing publication safety boundary for manual text too.
    if (/<\s*(?:script|style|iframe)\b|javascript\s*:/i.test(value) || /\{[%{][\s\S]*?[%}]\}/.test(value)) {
      throw new BadRequestException('Translation contains unsafe markup or Liquid.');
    }
    return { validation, glossaryMarks:reviewGlossaryMarks(item.sourceValue,draft.targetLocale,rules), rules: rules.map(rule => ({
      sourceTerm: rule.sourceTerm, targetTerm: rule.targetTerm, ruleType: rule.ruleType,
      targetLocale: rule.targetLocale, linguisticProfile: rule.linguisticProfile,
    })) };
  }

  async review(shopDomain: string, id: string, key: string, decision: unknown, value?: unknown, revision?: unknown, exceptions?:unknown, reviewerId?:string, note?:unknown, reopenProof?:unknown, timestamp?:string, signature?:string) {
    if(note!==undefined&&(typeof note!=='string'||note.length>5000||!['APPROVE','REJECT'].includes(String(decision)))) throw new BadRequestException('Invalid review note.');
    if (typeof decision !== 'string' || !['APPROVE', 'REJECT', 'CHECK', 'REOPEN', 'REOPEN_DISCARDED', 'CANCEL_REVISION'].includes(decision)) {
      throw new BadRequestException('Invalid review decision.');
    }
    const draft = await this.ownedDraft(shopDomain, id);
    const fields = this.asFields(draft.selectedFields).map(f => ({ ...f }));
    const item = fields.find(f => f.key === key);
    if (!item) throw new ConflictException('Theme field not found.');
    if (exceptions!==undefined && !['CHECK','APPROVE'].includes(decision)) throw new BadRequestException('Manual exceptions require a review check or approval.');
    if (decision === 'CHECK') {
      if(exceptions!==undefined && (!isEditable(item)||!idleDrafts.includes(draft.status)||fields.some(f=>f.publicationClaim))) throw new ConflictException('Draft is not available for human review.');
      return { ...(await this.checkCandidate(shopDomain, draft, item, value ?? item.translatedValue, exceptions, reviewerId)),
        status: item.itemStatus, valueDigest: hashValue(String(value ?? item.translatedValue)), published: false };
    }
    if (!idleDrafts.includes(draft.status) || fields.some(f => f.publicationClaim)) {
      throw new ConflictException('Draft is not available for human review.');
    }
    if ((item.reviewRevision ?? null) !== (revision ?? null)) {
      throw new ConflictException('Theme revision changed. Reload and retry.');
    }
    // Keep the paid review snapshot when lifecycle changes do not change the text.
    const previousRevision = item.reviewRevision ?? null;
    const previousText = item.translatedValue;
    const previousSource = item.sourceValue;
    let status = draft.status;
    if(decision==='REOPEN_DISCARDED') {
      const proof=verifyDiscardedReopenProof(shopDomain,reopenProof,timestamp,signature);
      if(!['REJECTED','DISCARDED'].includes(item.itemStatus??'')||item.publishedAt||item.revisionHistory?.length||
        !item.translatedValue?.trim()||!item.sourceValue?.trim()||proof.kind!=='THEME'||proof.workId!==draft.id||
        proof.field!==key||proof.key!==key||proof.gid!==draft.resourceGid||(proof.originalDigest??proof.digest)!==item.digest||proof.sourceValue!==item.sourceValue||
        proof.sourceLocale!==draft.sourceLocale||proof.targetLocale!==draft.targetLocale||proof.revision!==(item.reviewRevision??null)||
        (proof.targetDigest!==null&&!proof.targetOutdated&&proof.targetDigest!==hashValue(item.translatedValue)))
        throw new ConflictException('Discarded proposal no longer matches Shopify. Rescan before reopening.');
      const archive=await this.prisma.translationWorkspaceEvent.findFirst({where:{shopId:draft.shopId,kind:'THEME',workId:id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
      if(archive?.action==='ARCHIVE')throw new ConflictException('Restore the archived draft first.');
      const history=item.discardHistory??[];
      if(history.length>=20)throw new ConflictException('Theme discard history limit reached.');
      item.discardHistory=[...history,{value:item.translatedValue,status:item.itemStatus!,reopenedAt:new Date().toISOString(),
        ...(reviewerId?{actorId:reviewerId}:{}),...(item.discardNote||item.reviewNote?{note:item.discardNote??item.reviewNote}:{}),
        ...(item.reviewedAt?{reviewedAt:item.reviewedAt}:{}),...(item.aiReview?{aiReview:item.aiReview}:{}),
        ...(item.validationIssues!==undefined?{validationIssues:item.validationIssues}:{})}];
      item.digest=proof.digest;item.sourceVerifiedAt=new Date().toISOString();
      if(proof.targetDigest!==null)item.expectedTargetDigest=proof.targetDigest;else delete item.expectedTargetDigest;
      item.itemStatus='NEEDS_REVIEW';
      delete item.reviewedAt;delete item.discardNote;delete item.reviewNote;delete item.validationPassed;delete item.validationIssues;delete item.errorMessage;
      status=fields.some(f=>!['NEEDS_REVIEW','APPROVED','PUBLISHED','DISCARDED','OBSOLETE'].includes(f.itemStatus??''))?'PARTIAL_REVIEW':'NEEDS_REVIEW';
    } else if (decision === 'REOPEN') {
      if (!['APPROVED', 'PUBLISHED'].includes(item.itemStatus ?? '') ||
          typeof item.translatedValue !== 'string' || !item.translatedValue.trim() ||
          typeof item.sourceValue !== 'string' || !item.sourceValue.trim()) {
        throw new ConflictException('Theme revision requires an approved or published field with saved source.');
      }
      const proof=reopenProof!==undefined?verifyDiscardedReopenProof(shopDomain,reopenProof,timestamp,signature):null;
      if(proof&&(proof.kind!=='THEME'||proof.workId!==id||proof.key!==key||proof.field!==key||proof.gid!==draft.resourceGid||
        (proof.originalDigest??proof.digest)!==item.digest||(proof.originalSourceValue??proof.sourceValue)!==item.sourceValue||
        proof.sourceLocale!==draft.sourceLocale||proof.targetLocale!==draft.targetLocale||proof.revision!==(item.reviewRevision??null)||
        (item.itemStatus==='PUBLISHED'&&(proof.targetDigest!==hashValue(item.translatedValue)))||
        (item.expectedTargetDigest!==undefined&&proof.targetDigest!==item.expectedTargetDigest)||
        (item.itemStatus==='APPROVED'&&item.expectedTargetDigest===undefined&&proof.targetDigest!==null&&!proof.targetOutdated&&proof.targetDigest!==hashValue(item.translatedValue))))
        throw new ConflictException('Live source or target changed. Inspect Shopify before reopening.');
      const history = item.revisionHistory ?? [];
      if (history.length >= 20) throw new ConflictException('Theme revision history limit reached.');
      item.revisionHistory = [...history, {
        value: item.translatedValue, status: item.itemStatus!, reopenedAt: new Date().toISOString(), sourceDigest:item.digest,sourceValue:item.sourceValue,contentType:item.contentType,
        ...(proof&&proof.sourceValue!==item.sourceValue?{sourceChanged:true}:{}),
        ...(item.aiReview?{aiReview:item.aiReview}:{}),
        ...(item.reviewedAt ? { reviewedAt: item.reviewedAt } : {}),
        ...(item.reviewNote ? {reviewNote:item.reviewNote}:{}),
        ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
        ...(item.provider ? { provider: item.provider } : {}),
        ...(item.validationPassed !== undefined ? { validationPassed: item.validationPassed } : {}),
        ...(item.validationIssues !== undefined ? { validationIssues: item.validationIssues } : {}),
      }];
      if(proof){
        item.digest=proof.digest;item.sourceVerifiedAt=new Date().toISOString();
        if(proof.sourceValue!==item.sourceValue){
          item.sourceValue=proof.sourceValue;item.contentType=/<\/?[a-z][^>]*>/i.test(proof.sourceValue)?'HTML':'TEXT';
          item.sourceChangedOnReopen=true;
          // Previous paid report stays in history, never presented as current for a different source.
        }else delete item.sourceChangedOnReopen;
        if(item.itemStatus==='APPROVED'&&proof.targetDigest!==null)item.expectedTargetDigest=proof.targetDigest;
      }
      if (item.itemStatus === 'PUBLISHED') item.expectedTargetDigest = hashValue(item.translatedValue);
      item.itemStatus = 'NEEDS_REVIEW';
      delete item.reviewedAt;
      delete item.reviewNote;
      delete item.publishedAt;
      delete item.validationPassed;
      delete item.validationIssues;
      delete item.errorMessage;
      status = fields.some(f => !['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED', 'DISCARDED', 'OBSOLETE'].includes(f.itemStatus ?? ''))
        ? 'PARTIAL_REVIEW' : 'NEEDS_REVIEW';
    } else if (decision === 'CANCEL_REVISION') {
      const previous = item.revisionHistory?.at(-1);
      if (item.itemStatus !== 'NEEDS_REVIEW' || !previous || item.reviewedAt || previous.sourceChanged ||
          !['APPROVED','PUBLISHED'].includes(previous.status)) {
        throw new ConflictException('No open theme revision to cancel.');
      }
      item.translatedValue = previous.value;
      item.itemStatus = previous.status;
      if (previous.reviewedAt) item.reviewedAt = previous.reviewedAt; else delete item.reviewedAt;
      if(previous.reviewNote)item.reviewNote=previous.reviewNote;else delete item.reviewNote;
      if (previous.publishedAt) item.publishedAt = previous.publishedAt; else delete item.publishedAt;
      if (previous.provider) item.provider = previous.provider; else delete item.provider;
      if (previous.validationPassed !== undefined) item.validationPassed = previous.validationPassed; else delete item.validationPassed;
      if (previous.validationIssues !== undefined) item.validationIssues = previous.validationIssues; else delete item.validationIssues;
      if (previous.status === 'PUBLISHED') delete item.expectedTargetDigest;
      status = fields.some(f => !['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED', 'DISCARDED', 'OBSOLETE'].includes(f.itemStatus ?? ''))
        ? 'PARTIAL_REVIEW' : 'NEEDS_REVIEW';
    } else {
      if (!isEditable(item) || typeof item.translatedValue !== 'string' || !item.translatedValue.trim()) {
        throw new ConflictException('Only validated translations can be reviewed.');
      }
      if (decision === 'REJECT' && item.revisionHistory?.length) {
        throw new ConflictException('Cancel the open revision instead of discarding its history.');
      }
      if (decision === 'APPROVE') {
        const candidate = value === undefined ? item.translatedValue : value;
        const { validation } = await this.checkCandidate(shopDomain, draft, item, candidate, exceptions, reviewerId);
        if (!validation.passed) throw new BadRequestException({ message: 'The approved translation failed deterministic validation.', validation });
        if (candidate !== item.translatedValue) item.provider = 'MANUAL';
        item.translatedValue = candidate as string;
        item.validationPassed = validation.passed;
        item.validationIssues = validation.issues;
        delete item.errorMessage;
      }
      item.itemStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      item.reviewedAt = new Date().toISOString();
      if(typeof note==='string'&&note.trim())item.reviewNote=note.trim();else delete item.reviewNote;
    }
    item.reviewRevision = randomUUID();
    // Only rebind a report which was current before the transition and
    // whose reviewed translation is unchanged. Otherwise retain it as history.
    if (item.aiReview && typeof item.aiReview === 'object' &&
        (item.aiReview as {revision?:unknown}).revision === previousRevision &&
        item.translatedValue === previousText && item.sourceValue===previousSource) {
      item.aiReview = {...item.aiReview, revision:item.reviewRevision};
    }
    // Optimistic lock on updatedAt prevents concurrent review overwrites.
    const changed = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt, status: draft.status },
      data: { status, selectedFields: fields as unknown as Prisma.InputJsonValue },
    });
    if (changed.count !== 1) throw new ConflictException('Draft changed during review. Reload and retry.');
    return { id: draft.id, key, decision, status: 'SAVED_FOR_REVIEW_ONLY', published: false, ...(item.sourceValue!==previousSource?{sourceChanged:true}: {}) };
  }

  async recoverMissingField(shopDomain:string,id:string,input:{proof?:unknown;confirm?:unknown},actor?:string,timestamp?:string,signature?:string){
    if(input?.confirm!==true)throw new BadRequestException('Explicit recovery confirmation required.');
    const proof=verifyThemeRecovery(shopDomain,input.proof,this.config.get<string>('SHOPIFY_API_SECRET'),timestamp,signature);
    const draft=await this.ownedDraft(shopDomain,id);
    if(proof.draftId!==id||proof.gid!==draft.resourceGid||proof.themeId!==draft.themeId||proof.locale!==draft.targetLocale||proof.sourceLocale!==draft.sourceLocale||draft.sourceLocale!=='it'||!idleDrafts.includes(draft.status))
      throw new ConflictException('Recovery identity changed.');
    const fields=this.asFields(draft.selectedFields).map(f=>({...f}));
    const item=fields.find(f=>f.key===proof.oldKey);
    if(!item||!['APPROVED','PUBLISHED','OBSOLETE'].includes(item.itemStatus??'')||item.digest!==proof.oldDigest||(item.reviewRevision??null)!==proof.revision||
      !item.translatedValue?.trim()||!item.sourceValue?.trim()||fields.some(f=>f.publicationClaim||(typeof (f as any).aiReviewClaimAt==='string'&&Date.now()-Date.parse((f as any).aiReviewClaimAt)<240000)))
      throw new ConflictException('Recovery proposal changed or busy.');
    if(proof.action==='ARCHIVE_FIELD'){
      if(item.itemStatus==='OBSOLETE')return {id,key:item.key,status:'OBSOLETE'};
      item.archivedFieldStatus=item.itemStatus;item.archivedFieldAt=new Date().toISOString();item.archivedFieldBy=actor;
      item.itemStatus='OBSOLETE';
    }else{
      const c=proof.candidate!;
      if(fields.some(f=>f.key===c.key)||((item.revisionHistory?.length??0)>=20))throw new ConflictException('Recovery target already assigned or history limit reached.');
      const previousStatus=item.itemStatus==='OBSOLETE'?item.archivedFieldStatus??'APPROVED':item.itemStatus!;
      item.revisionHistory=[...(item.revisionHistory??[]),{value:item.translatedValue,status:previousStatus,reopenedAt:new Date().toISOString(),
        sourceKey:item.key,sourceDigest:item.digest,sourceValue:item.sourceValue,sourceChanged:true,contentType:item.contentType,
        ...(item.reviewedAt?{reviewedAt:item.reviewedAt}:{}),...(item.publishedAt?{publishedAt:item.publishedAt}:{}),...(item.reviewNote?{reviewNote:item.reviewNote}:{}),
        ...(item.aiReview?{aiReview:item.aiReview}:{}),...(item.provider?{provider:item.provider}:{}),...(item.validationPassed!==undefined?{validationPassed:item.validationPassed}:{}),...(item.validationIssues!==undefined?{validationIssues:item.validationIssues}:{})}];
      item.key=c.key;item.digest=c.digest;item.sourceValue=c.value;item.contentType=/<\/?[a-z][^>]*>/i.test(c.value)?'HTML':'TEXT';
      item.sourceVerifiedAt=new Date().toISOString();item.sourceChangedOnReopen=true;item.itemStatus='NEEDS_REVIEW';
      if(c.targetDigest!==null)item.expectedTargetDigest=c.targetDigest;else delete item.expectedTargetDigest;
      delete item.archivedFieldAt;delete item.archivedFieldBy;delete item.archivedFieldStatus;delete item.reviewedAt;delete item.publishedAt;delete item.reviewNote;delete item.validationPassed;delete item.validationIssues;delete item.errorMessage;delete item.aiReviewEligibleRevision;
    }
    item.reviewRevision=randomUUID();
    const status=fields.every(f=>['NEEDS_REVIEW','APPROVED','PUBLISHED','DISCARDED','OBSOLETE'].includes(f.itemStatus??''))?'NEEDS_REVIEW':'PARTIAL_REVIEW';
    const changed=await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${draft.shopId}),hashtext(${'workspace:THEME:'+id}))`;
      const archived=await tx.translationWorkspaceEvent.findFirst({where:{shopId:draft.shopId,kind:'THEME',workId:id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
      if(archived?.action==='ARCHIVE')throw new ConflictException('Restore the archived draft first.');
      return tx.themeTranslationDraft.updateMany({where:{id,shopId:draft.shopId,status:draft.status,updatedAt:draft.updatedAt},data:{status,selectedFields:JSON.parse(JSON.stringify(fields)) as Prisma.InputJsonValue}});
    });
    if(changed.count!==1)throw new ConflictException('Draft changed during recovery. Reload and retry.');
    return {id,key:item.key,status:item.itemStatus,sourceChanged:proof.action==='RELINK',published:false};
  }

  /** Gateway-only claim: once Shopify writes may be underway, local changes
   * are blocked. A subsequent request may only reconcile exact live readback. */
  async claimPublication(shopDomain: string, id: string, body: unknown, timestamp?: string, signature?: string, preflightOnly = false) {
    const claim = body as { key?: unknown; digest?: unknown; value?: unknown; revision?: unknown; expectedTargetDigest?: unknown; alreadyCurrent?: unknown } | null;
    if (!claim || typeof claim.key !== 'string' || typeof claim.digest !== 'string' ||
        typeof claim.value !== 'string' || claim.value.length > 25_000 || typeof claim.alreadyCurrent !== 'boolean') {
      throw new BadRequestException('Invalid publication claim.');
    }
    this.verifyPublicationSignature(shopDomain, id, 'claim', claim, timestamp, signature);
    const draft = await this.ownedDraft(shopDomain, id);
    const fields = this.asFields(draft.selectedFields).map(f => ({ ...f }));
    const item = fields.find(f => f.key === claim.key);
    if (!item || item.itemStatus !== 'APPROVED' || item.validationPassed !== true ||
        item.digest !== claim.digest || item.translatedValue !== claim.value ||
        (item.reviewRevision ?? null) !== (claim.revision ?? null) ||
        (item.expectedTargetDigest ?? null) !== (claim.expectedTargetDigest ?? null)) {
      throw new ConflictException('Approved field changed. Reload before publishing.');
    }
    if (draft.status === 'PUBLISHING') {
      if (item.publicationClaim && claim.alreadyCurrent) return preflightOnly ? { ready: true, reconciliationOnly: true } : { token: item.publicationClaim.token, reconciliationOnly: true };
      throw new ConflictException('Publication is unresolved. Verify the live translation on Shopify; no retry write is allowed.');
    }
    if (!idleDrafts.includes(draft.status) || fields.some(f => f.publicationClaim)) {
      throw new ConflictException('Theme draft is busy.');
    }
    const { validation } = await this.checkCandidate(shopDomain, draft, item, claim.value, undefined, undefined, true);
    if (!validation.passed) throw new BadRequestException({ code:'GLOSSARY_VALIDATION_CHANGED', message: 'Current glossary or validation changed. Reopen the field before publishing.', validation });
    if (preflightOnly) return { ready: true, reconciliationOnly: false };
    const token = randomUUID();
    item.publicationClaim = { token, previousStatus: draft.status };
    const changed = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt, status: draft.status },
      data: { status: 'PUBLISHING', selectedFields: fields as unknown as Prisma.InputJsonValue },
    });
    if (changed.count !== 1) throw new ConflictException('Draft changed during publication. Reload and retry.');
    return { token, reconciliationOnly: false };
  }

  private verifyPublicationSignature(shopDomain: string, id: string, kind: 'claim' | 'receipt', value: unknown,
      timestamp?: string, signature?: string) {
    const secret = this.config.get<string>('SHOPIFY_API_SECRET');
    const at = Number(timestamp);
    if (!secret || !Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 60_000 ||
        !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new ForbiddenException('Missing or expired gateway publication attestation.');
    }
    const expected = createHmac('sha256', secret).update(
      `${timestamp}\n${shopDomain}\n${JSON.stringify({ draftId: id, [kind]: value })}`,
    ).digest();
    const actual = Buffer.from(signature, 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new ForbiddenException('Invalid gateway publication attestation.');
    }
  }

  /** R4.8A.6: Shopify gateway sends an attested *verified* read-back receipt.
   * Browser-provided success signals cannot change publication state. */
  async recordPublication(shopDomain: string, id: string, body: unknown,
      timestamp?: string, signature?: string) {
    const receipt = body as { key?: unknown; digest?: unknown; value?: unknown;
      resourceGid?: unknown; locale?: unknown; token?: unknown } | null;
    if (!receipt || typeof receipt.key !== 'string' || typeof receipt.digest !== 'string' ||
      typeof receipt.value !== 'string' || typeof receipt.resourceGid !== 'string' ||
      typeof receipt.locale !== 'string' || receipt.key.length > 300 ||
      receipt.value.length > 25_000) {
      throw new BadRequestException('Invalid publication verification receipt.');
    }
    this.verifyPublicationSignature(shopDomain, id, 'receipt', receipt, timestamp, signature);
    const draft = await this.ownedDraft(shopDomain, id);
    if (draft.resourceGid !== receipt.resourceGid || draft.targetLocale !== receipt.locale) {
      throw new ConflictException('Publication identity does not match draft.');
    }
    const fields = this.asFields(draft.selectedFields).map(field => ({ ...field }));
    const item = fields.find(field => field.key === receipt.key);
    if (!item || item.digest !== receipt.digest || item.validationPassed !== true ||
        item.translatedValue !== receipt.value || !['APPROVED', 'PUBLISHED'].includes(item.itemStatus ?? '')) {
      throw new ConflictException('Field is not approved or verified content differs.');
    }
    if (item.itemStatus === 'PUBLISHED') {
      return { id, key: receipt.key, status: 'PUBLISHED', alreadyRecorded: true };
    }
    if (draft.status !== 'PUBLISHING' || !item.publicationClaim || receipt.token !== item.publicationClaim.token) {
      throw new ConflictException('Missing or stale publication claim.');
    }
    const status = item.publicationClaim.previousStatus;
    item.itemStatus = 'PUBLISHED';
    item.publishedAt = new Date().toISOString();
    const previousRevision = item.reviewRevision ?? null;
    item.reviewRevision = randomUUID();
    if(item.aiReview && typeof item.aiReview==='object' &&
       (item.aiReview as {revision?:unknown}).revision===previousRevision)
      item.aiReview={...item.aiReview,revision:item.reviewRevision};
    delete item.expectedTargetDigest;
    delete item.publicationClaim;
    const updated = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt },
      data: { status, selectedFields: fields as unknown as Prisma.InputJsonValue },
    });
    if (updated.count !== 1) {
      throw new ConflictException('Draft changed during publication receipt. Reload and verify.');
    }
    return { id, key: receipt.key, status: 'PUBLISHED', alreadyRecorded: false };
  }

}

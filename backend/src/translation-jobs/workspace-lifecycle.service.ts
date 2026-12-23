import { verifyDiscardedReopenProof, type ReopenProof } from './discarded-reopen-proof.js';
import { createHash, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { lockTranslationScope } from '../translation-coordination/translation-scope-lock.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';

type Kind = 'STANDARD' | 'THEME';
type Decision = 'ARCHIVE' | 'RESTORE' | 'DISCARD';
const terminal = ['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'];
const draftIdle = ['DRAFT', 'PARTIAL_REVIEW', 'NEEDS_REVIEW', 'APPROVED', 'PUBLISHED'];
const candidate = ['VALIDATED', 'NEEDS_REVIEW'] as const;
const themeCandidate = ['NEEDS_REVIEW', 'VALIDATION_FAILED', 'FAILED'];
const archiveActions = ['ARCHIVE', 'RESTORE'];

@Injectable()
export class WorkspaceLifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  private async shop(domain: string) {
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: domain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    return shop;
  }

  async list(domain: string) {
    const shop = await this.shop(domain);
    const [latest, events, grouped] = await this.prisma.$transaction([
      this.prisma.translationWorkspaceEvent.findMany({
        where: { shopId: shop.id, action: { in: archiveActions } },
        orderBy: { id: 'desc' }, distinct: ['kind', 'workId'],
        select: { kind: true, workId: true, action: true, createdAt: true },
      }),
      this.prisma.translationWorkspaceEvent.findMany({
        where: { shopId: shop.id }, orderBy: { id: 'desc' }, take: 50,
      }),
      this.prisma.translationJobItem.groupBy({
        by: ['jobId','status'], where: { job: { shopId: shop.id } }, _count: { _all: true },
      }),
    ], { isolationLevel: 'RepeatableRead' });
    const counts: Record<string, Record<string, number>> = {};
    for (const row of grouped) (counts[row.jobId] ??= {})[row.status] = row._count._all;
    return { archived: latest.filter(row => row.action === 'ARCHIVE'), events, counts };
  }

  async act(auth: ShopifyAuthContext, input: unknown, timestamp?:string, signature?:string) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid workspace action.');
    const { kind, workId, action, field, note } = input as Record<string, unknown>;
    if (action === 'REVISE' || action === 'REOPEN_DISCARDED') {
      if (kind !== 'STANDARD' || typeof workId !== 'string' || typeof field !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,100}$/.test(workId) || !/^[a-zA-Z0-9_-]{1,100}$/.test(field)) {
        throw new BadRequestException('Invalid workspace action.');
      }
      return this.revise(auth, workId, field, action==='REOPEN_DISCARDED'||(input as Record<string,unknown>).proof!==undefined ? verifyDiscardedReopenProof(auth.shopDomain,(input as Record<string,unknown>).proof,timestamp,signature) : undefined, action==='REOPEN_DISCARDED');
    }
    if ((kind !== 'STANDARD' && kind !== 'THEME') ||
        typeof workId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(workId) ||
        (action !== 'ARCHIVE' && action !== 'RESTORE' && action !== 'DISCARD') ||
        (action === 'DISCARD' && (typeof field !== 'string' || !field.trim() || field.length > 1000)) ||
        (note !== undefined && (typeof note !== 'string' || note.length > 5000))) {
      throw new BadRequestException('Invalid workspace action.');
    }
    const shop = await this.shop(auth.shopDomain);
    const target = kind as Kind;
    const decision = action as Decision;
    const reason = typeof note === 'string' && note.trim() ? note.trim() : null;
    return this.prisma.$transaction(async tx => {
      // Only local workspace operations are serialized by this lock. It never
      // changes a job, automation policy, publication state or a Shopify resource.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${shop.id}), hashtext(${'workspace:'+target+':'+workId}))`;
      const work = target === 'STANDARD'
        ? await tx.translationJob.findFirst({ where: { id: workId, shopId: shop.id }, select: { id: true, status: true, targetLocale: true } })
        : await tx.themeTranslationDraft.findFirst({ where: { id: workId, shopId: shop.id }, select: { id: true, status: true, targetLocale: true } });
      if (!work) throw new NotFoundException('Work not found.');
      if (decision !== 'DISCARD') {
        if (decision === 'ARCHIVE' && !(target === 'STANDARD' ? terminal : draftIdle).includes(work.status)) {
          throw new ConflictException('Work is still running.');
        }
        const previous = await tx.translationWorkspaceEvent.findFirst({
          where: { shopId: shop.id, kind: target, workId, action: { in: archiveActions } },
          orderBy: { id: 'desc' },
        });
        if ((previous?.action === 'ARCHIVE') === (decision === 'ARCHIVE')) return { changed: false };
      } else if (target === 'STANDARD') {
        // Preserve the published/approved snapshot. A concurrent approval,
        // AI-review claim or another discard must win or lose atomically.
        await lockTranslationScope(tx, shop.id, work.targetLocale);
        const item = await tx.translationJobItem.findFirst({
          where: { id: field as string, jobId: workId, job: { shopId: shop.id } },
          select: { id: true, status: true, approvedAt: true, publishedAt: true, aiReviewErrorMessage: true, updatedAt: true },
        });
        if (!item) throw new NotFoundException('Proposal not found.');
        if (item.status === 'REJECTED') return { changed: false };
        if (!terminal.includes(work.status) || !candidate.some(status => status === item.status) ||
            item.approvedAt || item.publishedAt || item.aiReviewErrorMessage === 'AI_REVIEW_IN_PROGRESS') {
          throw new ConflictException('Only unapproved, unpublished proposals outside active processing can be discarded.');
        }
        const updated = await tx.translationJobItem.updateMany({
          where: { id: item.id, jobId: workId, job: { shopId: shop.id, status: { in: ['COMPLETED','PARTIAL','FAILED','CANCELLED'] } },
            status: { in: [...candidate] }, approvedAt: null, publishedAt: null, updatedAt: item.updatedAt,
            OR: [{ aiReviewErrorMessage: null }, { aiReviewErrorMessage: { not: 'AI_REVIEW_IN_PROGRESS' } }] },
          data: { status: 'REJECTED', approvedValue: null, humanReviewedAt: new Date(), humanReviewNote: reason ?? 'Proposal discarded from workspace.' },
        });
        if (updated.count !== 1) throw new ConflictException('Proposal changed. Refresh and retry.');
      } else {
        const draft = await tx.themeTranslationDraft.findFirst({
          where: { id: workId, shopId: shop.id }, select: { status: true, selectedFields: true, updatedAt: true },
        });
        if (!draft || !Array.isArray(draft.selectedFields)) throw new ConflictException('Draft unavailable.');
        if (!draftIdle.includes(draft.status)) throw new ConflictException('Draft is being translated.');
        const fields = draft.selectedFields as Array<Record<string, Prisma.JsonValue>>;
        const item = fields.find(row => row && row.key === field);
        if (!item) throw new NotFoundException('Proposal not found.');
        if (item.itemStatus === 'DISCARDED') return { changed: false };
        if (typeof item.itemStatus !== 'string' || !themeCandidate.includes(item.itemStatus) || item.approvedAt || item.publishedAt ||
            (Array.isArray(item.revisionHistory) && item.revisionHistory.length > 0)) {
          throw new ConflictException('Only unapproved, unpublished theme proposals can be discarded.');
        }
        const revision = randomUUID();
        const report = item.aiReview;
        const currentReport = report && typeof report==='object' && !Array.isArray(report) &&
          report.revision === (item.reviewRevision??null);
        const updatedFields = fields.map(row => row === item
          ? { ...row, itemStatus: 'DISCARDED', reviewRevision:revision,
              ...(currentReport?{aiReview:{...report,revision}}:{}),reviewedAt: new Date().toISOString(), discardNote: reason } : row);
        // Keep underlying text, digest, validation and provider history.
        const hasPending = updatedFields.some(row => !['NEEDS_REVIEW','APPROVED','PUBLISHED','DISCARDED','OBSOLETE'].includes(String(row.itemStatus ?? '')));
        const updated = await tx.themeTranslationDraft.updateMany({
          where: { id: workId, shopId: shop.id, updatedAt: draft.updatedAt, status: draft.status },
          data: { selectedFields: updatedFields as Prisma.InputJsonValue, status: hasPending ? 'PARTIAL_REVIEW' : 'NEEDS_REVIEW' },
        });
        if (updated.count !== 1) throw new ConflictException('Draft changed. Refresh and retry.');
      }
      const event = await tx.translationWorkspaceEvent.create({
        data: { shopId: shop.id, kind: target, workId, action: decision,
          field: decision === 'DISCARD' ? field as string : null,
          actorId: auth.userId ?? null, note: reason },
      });
      return { changed: true, event };
    });
  }
  // Create a separate, manual-only review item; never rewrite a published snapshot.
  async revise(auth: ShopifyAuthContext, workId: string, itemId: string, proof?:ReopenProof, reopeningDiscard=!!proof) {
    const shop = await this.shop(auth.shopDomain);
    return this.prisma.$transaction(async tx => {
      const job = await tx.translationJob.findFirst({where:{id:workId,shopId:shop.id}});
      if (!job) throw new NotFoundException('Work not found.');
      await lockTranslationScope(tx, shop.id, job.targetLocale);
      const item = await tx.translationJobItem.findFirst({
        where:{id:itemId,jobId:workId,job:{shopId:shop.id}},
        include:{field:{include:{resource:true}},publicationDecision:true},
      });
      if (!item) throw new NotFoundException('Proposal not found.');
      const candidateValue=reopeningDiscard?item.translatedValue:item.approvedValue;
      if (!terminal.includes(job.status) ||
          (reopeningDiscard ? item.status!=='REJECTED'||!!item.approvedAt||!!item.publishedAt : !['APPROVED','PUBLISHED'].includes(item.status)||!item.approvedAt) ||
          !candidateValue?.trim() || item.aiReviewErrorMessage === 'AI_REVIEW_IN_PROGRESS' ||
          item.publicationDecision?.decision === 'IN_PROGRESS') {
        throw new ConflictException(reopeningDiscard?'Only discarded, never-approved proposals with saved text can be reopened.':'Revision requires an idle approved or published translation.');
      }
      // A reopened approval must not race with background approval or publication.
      const [policy,settings] = await Promise.all([
        tx.automationPolicy.findUnique({where:{shopId:shop.id}}),
        tx.shopSettings.findUnique({where:{shopId:shop.id}}),
      ]);
      if (!settings?.requireHumanReview || settings.autoTranslate || settings.autoPublish || settings.enableAiReview ||
          policy?.enabled || policy?.autoApprove || policy?.autoPublish || policy?.lockedUntil) {
        throw new ConflictException('Disable automation and enable mandatory human review before reopening.');
      }
      const f=item.field;
      const sourceChanged=!!proof&&proof.sourceValue!==item.sourceValue;
      if (f.deletedAt || f.resource.deletedAt || f.resource.shopId!==shop.id ||
          (proof&&f.sourceValue!==item.sourceValue&&f.sourceValue!==proof.sourceValue) || (sourceChanged&&reopeningDiscard) || (!proof&&f.sourceDigest!==item.sourceDigest) ||
          (proof&&f.sourceDigest!==item.sourceDigest&&f.sourceDigest!==proof.digest) || f.sourceLocale!==job.sourceLocale ||
          f.type==='URI') throw new ConflictException('Source changed or excluded. Rescan before reopening.');
      if(proof&&(proof.kind!=='STANDARD'||proof.workId!==job.id||proof.field!==item.id||proof.gid!==f.resource.shopifyResourceId||proof.key!==f.key||
          (proof.originalDigest??proof.digest)!==item.sourceDigest||(proof.originalSourceValue??proof.sourceValue)!==item.sourceValue||
          proof.sourceLocale!==job.sourceLocale||proof.targetLocale!==job.targetLocale||proof.revision!==item.updatedAt.toISOString()))
        throw new ConflictException('Source changed or excluded. Rescan before reopening.');
      const current = await tx.translationState.findUnique({where:{fieldId_targetLocale:{fieldId:item.fieldId,targetLocale:job.targetLocale}}});
      if (!current || (item.status==='PUBLISHED' && ((current.status!=='TRANSLATED'&&!(proof&&current.status==='OUTDATED')) || current.translatedValue!==item.approvedValue))) {
        throw new ConflictException('This publication is no longer the recorded current translation. Rescan before reopening.');
      }
      if(proof&&(proof.targetDigest!==(current.translatedValue==null?null:createHash('sha256').update(current.translatedValue).digest('hex'))||
          (reopeningDiscard&&proof.targetDigest!==null&&!proof.targetOutdated&&current.translatedValue!==candidateValue)))
        throw new ConflictException('The live translation changed. Rescan before reopening.');
      const competing = await tx.translationJobItem.findFirst({where:{
        id:{not:item.id},fieldId:item.fieldId,job:{shopId:shop.id,targetLocale:job.targetLocale},
        OR:[{status:{in:['PENDING','GENERATING','GENERATED','VALIDATED','NEEDS_REVIEW','APPROVED']}},
          {status:'PUBLISHED',publishedAt:{gt:item.publishedAt??item.approvedAt??item.humanReviewedAt??item.updatedAt}}]
      },select:{id:true}});
      if (competing) throw new ConflictException('Another current proposal exists. Open its review or resolve it first.');
      if (item.status==='APPROVED') {
        // Retain original approval metadata and value for audit; revoke its eligibility.
        const revoked=await tx.translationJobItem.updateMany({
          where:{id:item.id,jobId:job.id,status:'APPROVED',updatedAt:item.updatedAt,publishedAt:null},
          data:{status:'REJECTED'},
        });
        if (revoked.count!==1) throw new ConflictException('Proposal changed. Refresh and retry.');
      }
      const now=new Date();
      if(proof&&(f.sourceDigest!==proof.digest||f.sourceValue!==proof.sourceValue||current.status!==(proof.targetDigest===null?'MISSING':proof.targetOutdated?'OUTDATED':'TRANSLATED'))){
        // Refresh ONLY the attested field; no full-resource or global scan.
        // Optimistic comparison prevents replacing a newer local projection.
        const refreshed=await tx.translationField.updateMany({where:{id:f.id,resourceId:f.resourceId,
          sourceDigest:f.sourceDigest,sourceValue:f.sourceValue,sourceLocale:f.sourceLocale,updatedAt:f.updatedAt,deletedAt:null},data:{sourceDigest:proof.digest,sourceValue:proof.sourceValue}});
        if(refreshed.count!==1)throw new ConflictException('Scanner source changed. Refresh and retry.');
        const state=await tx.translationState.updateMany({where:{id:current.id,updatedAt:current.updatedAt},data:{scannedAt:now,status:proof.targetDigest===null?'MISSING':proof.targetOutdated?'OUTDATED':'TRANSLATED'}});
        if(state.count!==1)throw new ConflictException('Scanner target changed. Refresh and retry.');
      }
      // Existing jobs retain their model; newly opened manual jobs use the current configured reviewer.
      const configured = reopeningDiscard?await tx.aiConfiguration.findUnique({where:{shopId:shop.id},select:{reviewProvider:true,reviewModel:true}}):null;
      // The preceding item remains untouched for audit. Carry the last paid
      // review into the reopened item, but never carry automatic approval.
      const unchanged = candidateValue === item.translatedValue && !sourceChanged;
      const previousReport = item.aiReviewIssues;
      const report = previousReport && typeof previousReport === 'object' && !Array.isArray(previousReport)
        ? {...previousReport, historical: !unchanged || previousReport.historical === true}
        : previousReport;
      const copiedReview = item.aiReviewedAt ? {
        aiReviewedAt:item.aiReviewedAt, aiReviewScore:item.aiReviewScore,
        aiReviewProvider:item.aiReviewProvider, aiReviewModel:item.aiReviewModel,
        ...(report != null ? {aiReviewIssues:report as Prisma.InputJsonValue} : {}),
        aiReviewSuggestedTranslation:unchanged && !(report && typeof report==='object' && !Array.isArray(report) && report.historical===true)
          ? item.aiReviewSuggestedTranslation : null,
      } : {};
      const next=await tx.translationJob.create({data:{
        shopId:shop.id,sourceLocale:job.sourceLocale,targetLocale:job.targetLocale,status:'COMPLETED',origin:'MANUAL',
        totalItems:1,completedItems:1,startedAt:now,completedAt:now,
        reviewProvider:configured?.reviewProvider??job.reviewProvider,reviewModel:configured?.reviewModel??job.reviewModel,
        items:{create:{fieldId:item.fieldId,sourceDigest:proof?.digest??item.sourceDigest,sourceValue:proof?.sourceValue??item.sourceValue,
          translatedValue:candidateValue,status:'NEEDS_REVIEW',regeneratedFromItemId:item.id,...copiedReview}},
      },select:{id:true,items:{select:{id:true}}}});
      // Store only IDs and a hash of the current target (never its content) for overwrite protection.
      const expectedTargetDigest=current.translatedValue==null?null:createHash('sha256').update(current.translatedValue).digest('hex');
      await tx.translationWorkspaceEvent.create({data:{shopId:shop.id,kind:'STANDARD',workId:next.id,
        field:next.items[0].id,action:'REVISE',actorId:auth.userId??null,
        note:JSON.stringify({previousJobId:job.id,previousItemId:item.id,previousStatus:item.status,expectedTargetDigest,...(proof?{sourceVerifiedAt:now.toISOString(),previousSourceDigest:item.sourceDigest}: {})})}});
      return {changed:true,jobId:next.id,itemId:next.items[0].id,...(sourceChanged?{sourceChanged:true}:{}),...(proof?{sourceVerifiedAt:now.toISOString()}: {})};
    },{maxWait:10000,timeout:30000});
  }

}

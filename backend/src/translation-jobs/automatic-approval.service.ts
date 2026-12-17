import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

// 11F: deterministic checks, independent from Shopify publication and AI scoring.
// A failed check is intentionally a HUMAN review, not a worker error.
@Injectable()
export class AutomaticApprovalService {
  private readonly logger = new Logger(AutomaticApprovalService.name);
  constructor(private readonly prisma: PrismaService) {}

  async evaluate(shopifyDomain: string, jobId: string) {
    const job = await this.prisma.translationJob.findFirst({
      where: { id: jobId, shop: { shopifyDomain } },
      select: {
        id: true, shopId: true, origin: true, automationKey: true,
        shop: { select: { settings: { select: { requireHumanReview: true, autoPublish: true, enableAiReview: true } } } },
        provider: true, status: true, createdAt: true,
        items: {
          where: { status: { in: ['VALIDATED', 'NEEDS_REVIEW'] } },
          select: {
            id: true, status: true, sourceDigest: true, sourceValue: true,
            translatedValue: true, validationPassed: true,
            validationErrors: true, validationWarnings: true,
            aiReviewedAt: true, aiReviewPassed: true, aiReviewScore: true, aiReviewErrorMessage: true,
            field: {
              select: {
                sourceDigest: true, sourceValue: true, deletedAt: true,
                type: true, key: true,
                resource: { select: { deletedAt: true, resourceType: true } },
              },
            },
          },
          take: 100,
        },
      },
    });
    if (!job || job.origin !== 'MANUAL' || !job.automationKey?.startsWith('DEEPL_SCAN:') || job.provider !== 'DEEPL' || !['COMPLETED', 'PARTIAL'].includes(job.status)) {
      return { attempted: false, reason: 'NOT_DEEPL_AUTOMATION_JOB', approved: 0, skipped: 0 };
    }
    // Existing merchant-wide human-review and publishing switches are stronger guards.
    if (job.shop.settings?.requireHumanReview !== false || job.shop.settings.autoPublish !== false) {
      return { attempted: false, reason: 'MERCHANT_REQUIRES_HUMAN_REVIEW_OR_AUTO_PUBLISH_ENABLED', approved: 0, skipped: 0 };
    }
    const policy = await this.prisma.automationPolicy.findUnique({ where: { shopId: job.shopId } });
    if (!policy || !policy.enabled || policy.mode !== 'DEEPL' || !policy.autoApprove || !policy.autoApproveStrict || (policy.autoPublish && !policy.publicationEnabledAt) || (!policy.approvalEnabledAt || job.createdAt < policy.approvalEnabledAt)) {
      return { attempted: false, reason: 'STRICT_APPROVAL_NOT_OPTED_IN_OR_JOB_PREDATES_OPT_IN', approved: 0, skipped: 0 };
    }
    let approved = 0;
    let skipped = 0;
    for (const item of job.items) {
      const field = item.field;
      const excluded = field.type === 'URI' || /(^|[._-])(handle|url|email|phone|sku|barcode|price)([._-]|$)/i.test(field.key) ||
        !['PRODUCT', 'COLLECTION', 'PAGE', 'BLOG', 'ARTICLE'].includes(field.resource.resourceType);
      let reason = 'STRICT_VALIDATION_PASSED';
      if (item.status !== 'VALIDATED') reason = 'NEEDS_HUMAN_REVIEW';
      else if (excluded) reason = 'RESTRICTED_FIELD';
      else if (field.deletedAt || field.resource.deletedAt || field.sourceDigest !== item.sourceDigest || field.sourceValue !== item.sourceValue) reason = 'SOURCE_CHANGED';
      else if (item.validationPassed !== true || item.validationErrors !== 0 || item.validationWarnings !== 0) reason = 'QUALITY_GUARD_FAILED';
      else if (!item.translatedValue?.trim() || item.translatedValue.trim() === item.sourceValue.trim()) reason = 'NO_VALID_TRANSLATION';
      else if (item.aiReviewErrorMessage) reason = 'AI_REVIEW_NOT_PASSED';
      else if ((job.shop.settings?.enableAiReview || item.aiReviewedAt) && (!item.aiReviewedAt || item.aiReviewPassed !== true || (item.aiReviewScore ?? 0) < 90)) reason = 'AI_REVIEW_NOT_PASSED';

      try {
        const changed = await this.prisma.$transaction(async tx => {
          // Recheck both the policy and the newly editable merchant guard
          // before attempting each item; never relax the 11F criteria.
          const live = await tx.automationPolicy.findUnique({ where: { shopId: job.shopId } });
          if (!live?.enabled || !live.autoApprove || !live.autoApproveStrict || (live.autoPublish && !live.publicationEnabledAt) || live.mode !== 'DEEPL' || !live.approvalEnabledAt || job.createdAt < live.approvalEnabledAt) return false;
          const settings = await tx.shopSettings.findUnique({ where: { shopId: job.shopId }, select: { requireHumanReview: true, autoPublish: true, enableAiReview: true } });
          if (settings?.requireHumanReview !== false || settings.autoPublish !== false) return false;
          const exists = await tx.automationApprovalDecision.findUnique({ where: { itemId: item.id } });
          if (exists) return false;
          if (reason === 'STRICT_VALIDATION_PASSED' && settings.enableAiReview && (!item.aiReviewedAt || item.aiReviewPassed !== true || (item.aiReviewScore ?? 0) < 90)) reason = 'AI_REVIEW_NOT_PASSED';
          if (reason === 'STRICT_VALIDATION_PASSED') {
            const updated = await tx.translationJobItem.updateMany({
              where: {
                id: item.id, jobId: job.id, status: 'VALIDATED',
                sourceDigest: item.sourceDigest,
                validationPassed: true, validationErrors: 0, validationWarnings: 0,
                approvedAt: null, publishedAt: null,
                aiReviewErrorMessage: null, aiReviewedAt: item.aiReviewedAt, aiReviewPassed: item.aiReviewPassed, aiReviewScore: item.aiReviewScore,
                job: { shop: { settings: { is: { requireHumanReview: false, autoPublish: false, ...(!item.aiReviewedAt || item.aiReviewPassed !== true || (item.aiReviewScore ?? 0) < 90 ? { enableAiReview: false } : {}) } } } },
                field: { sourceDigest: item.sourceDigest, sourceValue: item.sourceValue, deletedAt: null, resource: { deletedAt: null } },
              },
              data: { status: 'APPROVED', approvedValue: item.translatedValue, approvedAt: new Date(), humanReviewedAt: null },
            });
            if (updated.count !== 1) reason = 'CHANGED_CONCURRENTLY';
          }
          await tx.automationApprovalDecision.create({
            data: { shopId: job.shopId, jobId: job.id, itemId: item.id,
              decision: reason === 'STRICT_VALIDATION_PASSED' ? 'APPROVED' : 'SKIPPED',
              reason, sourceDigest: item.sourceDigest },
          });
          return reason === 'STRICT_VALIDATION_PASSED';
        });
        if (changed) approved++; else skipped++;
      } catch (error) {
        skipped++;
        this.logger.error(`Strict approval for ${item.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { attempted: true, reason: 'STRICT_EVALUATION_FINISHED', approved, skipped };
  }
}

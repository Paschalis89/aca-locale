import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';

import { GlossaryService } from '../glossary/glossary.service.js';

import { estimateUsageCost } from '../translation-usage/translation-usage-cost.js';

import { AiTranslationReviewerService } from '../translation-review/ai-translation-reviewer.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { CONTEXT_REVIEW_VERSION, isReviewableValidation, checkCorrection } from './contextual-review.js';

const REVIEW_IN_PROGRESS = 'AI_REVIEW_IN_PROGRESS';
const CLAIM_TIMEOUT_MS = 15 * 60 * 1000;

@Injectable()
export class TranslationReviewExecutorService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly reviewer: AiTranslationReviewerService,

    private readonly glossary: GlossaryService,

    private readonly validator: TranslationValidatorService,
  ) {}

  async reviewJob(
    shopifyDomain: string,

    jobId: string,
    options: { automatic?: boolean; itemId?:string; onOpen?:boolean; force?:boolean } = {},
  ) {
    const job = await this.prisma.translationJob.findFirst({
      where: {
        id: jobId,

        shop: {
          shopifyDomain,
        },
      },

      include: {
        shop: { select: { settings: { select: { enableAiReview: true, aiReviewOnOpen: true } } } },
        items: {
          include: {
            field: {
              select: {
                key: true,

                type: true,

                resource: {
                  select: {
                    resourceType: true,
                  },
                },
              },
            },
          },

          orderBy: {
            createdAt: 'asc',
          },
        },
      },
    });

    if (!job) {
      throw new NotFoundException('Translation job not found.');
    }

    if (job.status !== 'COMPLETED' && job.status !== 'PARTIAL') {
      throw new BadRequestException(
        `Translation job cannot be reviewed from status "${job.status}".`,
      );
    }

    if(options.itemId&&!job.items.some(i=>i.id===options.itemId))throw new NotFoundException('Translation item not found.');
    const configured=options.itemId&&(!job.reviewProvider||!job.reviewModel)?await this.prisma.aiConfiguration.findUnique({where:{shopId:job.shopId}}):null;
    const provider=configured?configured.reviewProvider:job.reviewProvider;
    const model=configured?configured.reviewModel:job.reviewModel;
    if (!provider || !model) {
      throw new BadRequestException(
        'Translation job has no AI reviewer snapshot.',
      );
    }

    if(options.onOpen){
      const archive=await this.prisma.translationWorkspaceEvent.findFirst({where:{shopId:job.shopId,kind:'STANDARD',workId:job.id,action:{in:['ARCHIVE','RESTORE']}},orderBy:{id:'desc'}});
      if(archive?.action==='ARCHIVE')throw new BadRequestException('Restore the archived job before automatic AI review.');
    }
    const force=options.force===true && !!options.itemId && !options.automatic;
    let reviewedItems = 0;

    let approvedItems = 0;

    let needsReviewItems = 0;

    let failedReviews = 0;
    let skippedUnsafe = 0;
    let skippedConcurrent = 0;

    let inputTokens = 0;

    let outputTokens = 0;

    for (const item of job.items) {
      if(options.itemId&&item.id!==options.itemId)continue;
      if (!['VALIDATED', 'NEEDS_REVIEW'].includes(item.status) ||
          !item.translatedValue?.trim() || (item.aiReviewedAt && !force) || item.humanReviewedAt ||
          item.approvedAt || item.publishedAt) continue;
      if (options.automatic && (!job.shop.settings?.enableAiReview || (options.onOpen && !job.shop.settings.aiReviewOnOpen))) break;
      if(options.onOpen && item.aiReviewErrorMessage) continue;
      if (item.aiReviewErrorMessage === REVIEW_IN_PROGRESS &&
          Date.now() - item.updatedAt.getTime() < CLAIM_TIMEOUT_MS) {
        skippedConcurrent++;
        continue;
      }

      // Optimistic, tenant-scoped claim. No long database transaction across a
      // provider call; a crashed worker's claim expires after 15 minutes.
      const current = {
        id: item.id, jobId: job.id, status: item.status,
        sourceDigest: item.sourceDigest, sourceValue: item.sourceValue,
        translatedValue: item.translatedValue, aiReviewedAt: item.aiReviewedAt??null,
        approvedAt: null, humanReviewedAt: null, publishedAt: null,
        job: { shop: { shopifyDomain, ...(options.automatic ? { settings: { is: { enableAiReview: true, ...(options.onOpen?{aiReviewOnOpen:true}:{}) } } } : {}) } },
        field: { sourceDigest: item.sourceDigest, sourceValue: item.sourceValue, deletedAt: null, resource: { deletedAt: null } },
      };
      let claimedAt: Date | null = null;
      let providerStarted = false;
      let usageRecorded = false;
      try {
        const glossaryRules = await this.glossary.resolveRulesForText(
          shopifyDomain, job.sourceLocale, job.targetLocale, item.sourceValue,
        );
        const input = {
          sourceValue: item.sourceValue, translatedValue: item.translatedValue,
          sourceLocale: job.sourceLocale, targetLocale: job.targetLocale,
          resourceType: item.field.resource.resourceType, fieldKey: item.field.key,
          contentType: item.field.type, provider, model,
          glossaryRules,
        };
        const validation = this.validator.validate(input);
        const snapshot = {
          validatedAt: new Date(), validationPassed: validation.passed,
          validationErrors: validation.errorCount, validationWarnings: validation.warningCount,
          validationVersion: validation.version,
          validationIssues: JSON.parse(JSON.stringify(validation.issues)),
        };
        if (!isReviewableValidation(validation)) {
          skippedUnsafe++;
          // Fresh structural or glossary-conflict failure must not retain an
          // earlier clean snapshot. This does not trigger a paid provider call.
          await this.prisma.translationJobItem.updateMany({
            where: { ...current, updatedAt: item.updatedAt },
            data: { ...snapshot, status: 'NEEDS_REVIEW' },
          });
          continue;
        }
        const now = new Date();
        const claim = await this.prisma.translationJobItem.updateMany({
          where: { ...current, updatedAt: item.updatedAt, aiReviewErrorMessage: item.aiReviewErrorMessage },
          data: { aiReviewErrorMessage: REVIEW_IN_PROGRESS, updatedAt: now },
        });
        if (claim.count !== 1) {
          skippedConcurrent++;
          continue;
        }
        claimedAt = now;
        providerStarted = true;
        const result = await this.reviewer.review(input);
        inputTokens += result.inputTokens;
        outputTokens += result.outputTokens;
        await this.recordUsage({
          shopId: job.shopId, jobId: job.id, itemId: item.id,
          provider: result.provider, model: result.model, success: true,
          usageKnown: true, inputTokens: result.inputTokens, outputTokens: result.outputTokens,
        });
        usageRecorded = true;

        const suggestion = result.suggestedTranslation;
        // Re-resolve the current glossary before storing a suggestion. The
        // human approval service will also validate the edited value later.
        const liveRules = await this.glossary.resolveRulesForText(
          shopifyDomain, job.sourceLocale, job.targetLocale, item.sourceValue,
        );
        const liveValidation = this.validator.validate({ ...input, glossaryRules: liveRules });
        const candidateValidation = suggestion ? this.validator.validate({
          ...input, translatedValue: suggestion, glossaryRules: liveRules,
        }) : null;
        const rulesChanged = JSON.stringify(glossaryRules) !== JSON.stringify(liveRules);
        const correction = checkCorrection(item.translatedValue, suggestion, result.suggestedScore, rulesChanged?null:candidateValidation);
        const issues = [...result.issues];
        if (rulesChanged) issues.push({ code: 'GLOSSARY_CHANGED_DURING_REVIEW', severity: 'WARNING', message: 'Le regole del glossario sono cambiate durante la revisione IA; è necessaria una verifica umana.' });
        if (!liveValidation.passed || !isReviewableValidation(liveValidation)) issues.push({ code: 'DETERMINISTIC_VALIDATION_NOT_PASSED', severity: 'ERROR', message: 'La traduzione originale non supera la validazione tecnica attuale.' });
        if (correction.state === 'BLOCKED') issues.push({ code: 'AI_CORRECTION_BLOCKED', severity: 'WARNING', message: 'La correzione suggerita non ha superato la validazione tecnica e non è stata salvata.' });
        const passed = result.approved && issues.length === 0 && liveValidation.passed;
        // A contextual rule remains human-reviewed even when linguistically
        // compliant. A previously NEEDS_REVIEW item is never promoted by AI.
        const needsHuman = !passed || result.context.requiresHumanReview ||
          item.status === 'NEEDS_REVIEW' || liveValidation.issues.some(i => i.code === 'GLOSSARY_CONTEXT_REVIEW_REQUIRED');
        const changed = await this.prisma.translationJobItem.updateMany({
          // Don't require the automation toggle at completion: an already-paid
          // response may be stored, but a new claim is blocked after opt-out.
          where: { ...current, job: { shop: { shopifyDomain } }, updatedAt: claimedAt, aiReviewErrorMessage: REVIEW_IN_PROGRESS },
          data: {
            validatedAt: new Date(), validationPassed: liveValidation.passed,
            validationErrors: liveValidation.errorCount, validationWarnings: liveValidation.warningCount,
            validationVersion: liveValidation.version,
            validationIssues: JSON.parse(JSON.stringify(liveValidation.issues)),
            status: needsHuman ? 'NEEDS_REVIEW' : 'VALIDATED',
            aiReviewedAt: new Date(), aiReviewPassed: passed,
            aiReviewScore: result.score,
            aiReviewIssues: JSON.parse(JSON.stringify({
              version: CONTEXT_REVIEW_VERSION, automatic:options.automatic===true, issues, context: result.context,
              correction, requiresHumanReview: needsHuman,
            })),
            aiReviewSuggestedTranslation: correction.state === 'VALIDATED' ? suggestion : null,
            aiReviewProvider: result.provider, aiReviewModel: result.model,
            aiReviewErrorMessage: null,
          },
        });
        if (changed.count !== 1) { skippedConcurrent++; continue; }
        reviewedItems++;
        if (needsHuman) needsReviewItems++; else approvedItems++;
      } catch (error) {
        failedReviews++;
        const reviewErrorMessage = this.errorMessage(error);
        if (providerStarted && !usageRecorded) await this.recordUsage({
          shopId: job.shopId, jobId: job.id, itemId: item.id,
          provider, model, success: false,
          usageKnown: false, inputTokens: 0, outputTokens: 0, errorMessage: reviewErrorMessage,
        });
        await this.prisma.translationJobItem.updateMany({
          where: { ...current, job: { shop: { shopifyDomain } },
            updatedAt: claimedAt ?? item.updatedAt,
            aiReviewErrorMessage: claimedAt ? REVIEW_IN_PROGRESS : item.aiReviewErrorMessage },
          data: { aiReviewErrorMessage: reviewErrorMessage },
        });
      }
    }

    const result = await this.prisma.translationJob.findUnique({
      where: {
        id: job.id,
      },

      include: {
        items: {
          include: {
            field: {
              select: {
                key: true,

                type: true,

                sourceLocale: true,

                resource: {
                  select: {
                    resourceType: true,

                    shopifyResourceId: true,
                  },
                },
              },
            },
          },

          orderBy: {
            createdAt: 'asc',
          },
        },
      },
    });

    return {
      ...result,

      reviewExecution: {
        provider,

        model,

        reviewedItems,

        approvedItems,

        needsReviewItems,

        failedReviews,
        skippedUnsafe,
        skippedConcurrent,

        inputTokens,

        outputTokens,
      },
    };
  }

  async reviewCompletedJobIfEnabled(shopifyDomain: string, jobId: string) {
    const job = await this.prisma.translationJob.findFirst({
      where: { id: jobId, shop: { shopifyDomain, settings: { is: { enableAiReview: true } } } },
      select: { status: true, reviewProvider: true, reviewModel: true },
    });
    if (!job || !['COMPLETED', 'PARTIAL'].includes(job.status) || !job.reviewProvider || !job.reviewModel) return null;
    return this.reviewJob(shopifyDomain, jobId, { automatic: true });
  }

  private async recordUsage(input: {
    shopId: string;

    jobId: string;

    itemId: string;

    provider: string;

    model: string | null;

    success: boolean;

    usageKnown: boolean;

    inputTokens: number;

    outputTokens: number;

    errorMessage?: string | null;
  }) {
    try {
      // Pricing lookup is best-effort: a temporarily unavailable pricing
      // profile must not prevent recording the provider usage event.
      let pricingProfile: { rules: unknown; version: number } | null = null;
      try {
        pricingProfile = await this.prisma.usagePricingProfile.findUnique({
          where: { shopId: input.shopId }, select: { rules: true, version: true },
        });
      } catch (pricingError) {
        console.error('[ACA Locale] Unable to load usage pricing profile:', pricingError);
      }
      const pricing = pricingProfile
        ? { rules: pricingProfile.rules as Record<string, import('../translation-usage/translation-usage-cost.js').UsagePricingRule>, version: String(pricingProfile.version) }
        : undefined;
      const cost = input.usageKnown
        ? estimateUsageCost({
            provider: input.provider,

            model: input.model,

            inputTokens: input.inputTokens,

            outputTokens: input.outputTokens,
          }, pricing)
        : {
            estimatedCostMicrousd: null,

            pricingKey: null,

            pricingVersion:
              pricing?.version ?? process.env.ACA_LOCALE_USAGE_PRICING_VERSION ?? null,
          };

      await this.prisma.translationUsageEvent.create({
        data: {
          shopId: input.shopId,

          jobId: input.jobId,

          itemId: input.itemId,

          stage: 'AI_REVIEW',

          provider: input.provider,

          model: input.model,

          success: input.success,

          fallback: false,

          usageKnown: input.usageKnown,

          billedCharacters: 0,

          inputTokens: input.inputTokens,

          outputTokens: input.outputTokens,

          estimatedCostMicrousd: cost.estimatedCostMicrousd,

          pricingKey: cost.pricingKey,

          pricingVersion: cost.pricingVersion,

          errorMessage: input.errorMessage ?? null,
        },
      });
    } catch (error) {
      console.error(
        '[ACA Locale] Unable to persist AI review usage event:',
        error,
      );
    }
  }

  private errorMessage(error: unknown) {
    if (error instanceof Error) {
      return error.message;
    }

    return String(error);
  }
}

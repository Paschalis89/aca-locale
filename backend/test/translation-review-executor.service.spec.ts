import { describe, expect, it, vi } from 'vitest';

import { TranslationReviewExecutorService } from '../src/translation-review/translation-review-executor.service.js';
import { TranslationValidatorService } from '../src/translation-validation/translation-validator.service.js';

function reviewJob() {
  return {
    id: 'job-1',
    shopId: 'shop-1',
    sourceLocale: 'en',
    targetLocale: 'it',
    status: 'COMPLETED',
    reviewProvider: 'ANTHROPIC',
    reviewModel: 'claude-sonnet-5-5',
    shop: { settings: { enableAiReview: false } },
    items: [
      {
        id: 'item-1',
        status: 'VALIDATED',
        sourceValue: 'Gift Card',
        translatedValue: 'Buono regalo',
        sourceDigest: 'digest-1',
        aiReviewedAt: null,
        humanReviewedAt: null,
        approvedAt: null,
        publishedAt: null,
        aiReviewErrorMessage: null,
        updatedAt: new Date(),
        field: {
          key: 'title',
          type: 'SINGLE_LINE_TEXT_FIELD',
          resource: {
            resourceType: 'PRODUCT',
          },
        },
      },
    ],
  };
}

function createPrisma() {
  return {
    translationJob: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    translationJobItem: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    usagePricingProfile: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    translationUsageEvent: {
      create: vi.fn(),
    },
  } as any;
}

describe('TranslationReviewExecutorService', () => {
  it('stores a reviewer suggestion without overwriting translatedValue', async () => {
    const prisma = createPrisma();
    const job = reviewJob();
    prisma.translationJob.findFirst.mockResolvedValue(job);
    prisma.translationJob.findUnique.mockResolvedValue(job);
    prisma.translationUsageEvent.create.mockResolvedValue({ id: 'usage-1' });

    const reviewer = {
      review: vi.fn().mockResolvedValue({
        approved: false,
        score: 72,
        issues: [{ code: 'WORDING', severity: 'WARNING', message: 'Prefer the natural wording.' }],
        suggestedTranslation: 'Carta regalo',
        suggestedScore: 98,
        context: { totalOccurrences: 0, complete: true, requiresHumanReview: false, rows: [] },
        provider: 'ANTHROPIC',
        model: 'claude-sonnet-5-5',
        inputTokens: 100,
        outputTokens: 25,
      }),
    } as any;

    const glossary = { resolveRulesForText: vi.fn().mockResolvedValue([]) } as any;
    const service = new TranslationReviewExecutorService(prisma, reviewer, glossary, new TranslationValidatorService());
    const result = await service.reviewJob('shop-a.myshopify.com', 'job-1');

    // The first conditional update is the claim. The second may store the
    // response only if the same item, draft and claim are still current.
    expect(prisma.translationJobItem.updateMany).toHaveBeenCalledTimes(2);
    expect(reviewer.review).toHaveBeenCalledOnce();
    const [claim, final] = prisma.translationJobItem.updateMany.mock.calls.map(([arg]: any[]) => arg);
    expect(claim).toMatchObject({
      where: { id: 'item-1', jobId: 'job-1', sourceDigest: 'digest-1', aiReviewedAt: null,
        aiReviewErrorMessage: null, updatedAt: job.items[0].updatedAt,
        job: { shop: { shopifyDomain: 'shop-a.myshopify.com' } } },
      data: { aiReviewErrorMessage: 'AI_REVIEW_IN_PROGRESS' },
    });
    expect(final.where).toMatchObject({
      aiReviewErrorMessage: 'AI_REVIEW_IN_PROGRESS', updatedAt: claim.data.updatedAt,
      sourceValue: 'Gift Card', translatedValue: 'Buono regalo',
      approvedAt: null, humanReviewedAt: null, publishedAt: null,
    });
    const data = final.data;
    expect(data).toMatchObject({
      status: 'NEEDS_REVIEW',
      aiReviewPassed: false,
      aiReviewScore: 72,
      aiReviewSuggestedTranslation: 'Carta regalo',
    });
    expect(data).not.toHaveProperty('translatedValue');
    expect(data).not.toHaveProperty('approvedAt');
    expect(data).not.toHaveProperty('publishedAt');
    expect(data.aiReviewIssues).toMatchObject({
      version: 'ACA_CONTEXT_REVIEW_V1', requiresHumanReview: true,
      correction: { state: 'VALIDATED', score: 98 },
    });
    expect(prisma.translationUsageEvent.create).toHaveBeenCalledOnce();
    expect(result.reviewExecution).toMatchObject({ reviewedItems: 1, needsReviewItems: 1, failedReviews: 0 });
  });

  it('keeps the generated translation usable when the AI reviewer fails', async () => {
    const prisma = createPrisma();
    const job = reviewJob();
    prisma.translationJob.findFirst.mockResolvedValue(job);
    prisma.translationJob.findUnique.mockResolvedValue(job);
    prisma.translationUsageEvent.create.mockResolvedValue({ id: 'usage-1' });

    const reviewer = {
      review: vi.fn().mockRejectedValue(new Error('review provider offline')),
    } as any;

    const glossary = { resolveRulesForText: vi.fn().mockResolvedValue([]) } as any;
    const service = new TranslationReviewExecutorService(prisma, reviewer, glossary, new TranslationValidatorService());
    const result = await service.reviewJob('shop-a.myshopify.com', 'job-1');

    expect(reviewer.review).toHaveBeenCalledOnce();
    expect(prisma.translationJobItem.updateMany).toHaveBeenCalledTimes(2);
    const [claim, failure] = prisma.translationJobItem.updateMany.mock.calls.map(([arg]: any[]) => arg);
    expect(claim.data.aiReviewErrorMessage).toBe('AI_REVIEW_IN_PROGRESS');
    expect(failure.where).toMatchObject({
      aiReviewErrorMessage: 'AI_REVIEW_IN_PROGRESS', updatedAt: claim.data.updatedAt,
      translatedValue: 'Buono regalo', aiReviewedAt: null,
    });
    const data = failure.data;
    expect(data).toEqual({
      aiReviewErrorMessage: 'review provider offline',
    });
    expect(data).not.toHaveProperty('status');
    expect(data).not.toHaveProperty('translatedValue');
    expect(prisma.translationUsageEvent.create).toHaveBeenCalledOnce();
    expect(prisma.translationUsageEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ stage: 'AI_REVIEW', success: false, usageKnown: false }),
    }));
    expect(result.reviewExecution).toMatchObject({ reviewedItems: 0, failedReviews: 1 });
  });
});

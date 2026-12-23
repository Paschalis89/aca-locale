import { TranslationReviewExecutorService } from './translation-review-executor.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { buildContextOccurrences, assessContext } from './contextual-review.js';

const glossaryRules = [{
  id: 'g1', glossaryId: 'glossary-1', glossaryName: 'Master Glossary',
  sourceTerm: 'ceramica', targetLocale: 'en', targetTerm: 'ceramics',
  ruleType: 'PREFERRED_TRANSLATION' as const, caseSensitive: false, notes: null,
  linguisticProfile: { category: 'TERM' as const, mode: 'CONTEXTUAL' as const, feature: 'INFLECTION' as const, sourceVariants: [], targetVariants: ['ceramic'] },
}];
const input = { sourceValue: 'Ciotola in ceramica', translatedValue: 'Ceramics bowl', sourceLocale: 'it', targetLocale: 'en', provider: 'ANTHROPIC' as const, model: 'test-model', glossaryRules };
const context = assessContext(buildContextOccurrences(input), [{
  id: 'g1', sourceRole: 'NOUN', targetRole: 'NOUN', targetForm: 'Ceramics',
  verdict: 'CONTEXT_MISMATCH', explanation: 'Serve una forma attributiva.',
}], input.translatedValue);

function fixture(overrides: Record<string, unknown> = {}, resultOverrides: Record<string, unknown> = {}) {
  const item = { id: 'item-1', status: 'VALIDATED', sourceValue: input.sourceValue,
    translatedValue: input.translatedValue, sourceDigest: 'digest',
    aiReviewedAt: null, approvedAt: null, publishedAt: null, humanReviewedAt: null,
    updatedAt: new Date(), aiReviewErrorMessage: null,
    field: { key: 'title', type: 'SINGLE_LINE_TEXT_FIELD', resource: { resourceType: 'PRODUCT' } },
    ...overrides };
  const job = { id: 'job-1', shopId: 'shop-1', sourceLocale: 'it', targetLocale: 'en', status: 'COMPLETED',
    reviewProvider: 'ANTHROPIC', reviewModel: 'test-model', shop: { settings: { enableAiReview: true } }, items: [item] };
  const prisma = {
    translationJob: { findFirst: vi.fn().mockResolvedValue(job), findUnique: vi.fn().mockResolvedValue(job) },
    translationJobItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    usagePricingProfile: { findUnique: vi.fn().mockResolvedValue(null) },
    translationUsageEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const reviewer = { review: vi.fn().mockResolvedValue({
    approved: false, score: 82, issues: [], suggestedTranslation: 'Ceramic bowl', suggestedScore: 98, context,
    provider: 'ANTHROPIC', model: 'test-model', inputTokens: 20, outputTokens: 8, ...resultOverrides,
  }) };
  const glossary = { resolveRulesForText: vi.fn().mockResolvedValue(glossaryRules) };
  const service = new TranslationReviewExecutorService(prisma as any, reviewer as any, glossary as any, new TranslationValidatorService());
  return { service, prisma, reviewer, glossary, job };
}
const run = (f: ReturnType<typeof fixture>) => f.service.reviewJob('shop-a.myshopify.com', 'job-1');
describe('12I contextual review executor', () => {
  it('passes tenant glossary context, records one paid call, stores a validated correction without approval', async () => {
    const f = fixture();
    const result = await run(f);
    expect(f.reviewer.review).toHaveBeenCalledOnce();
    expect(f.reviewer.review).toHaveBeenCalledWith(expect.objectContaining({ glossaryRules }));
    expect(f.glossary.resolveRulesForText).toHaveBeenCalledWith('shop-a.myshopify.com', 'it', 'en', input.sourceValue);
    expect(f.prisma.translationUsageEvent.create).toHaveBeenCalledOnce();
    expect(f.prisma.translationJobItem.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'NEEDS_REVIEW', aiReviewSuggestedTranslation: 'Ceramic bowl',
        aiReviewIssues: expect.objectContaining({ version: 'ACA_CONTEXT_REVIEW_V1', correction: expect.objectContaining({ state: 'VALIDATED', score: 98 }) }) }),
    }));
    expect(result.reviewExecution).toMatchObject({ reviewedItems: 1, needsReviewItems: 1 });
  });
  it('explicit item review charges only for the selected field, even when automatic review is disabled',async()=>{
    const f=fixture();
    f.job.shop.settings.enableAiReview=false;
    f.job.items.push({...f.job.items[0],id:'item-2'});
    const result=await f.service.reviewJob('shop-a.myshopify.com','job-1',{itemId:'item-2'});
    expect(result.reviewExecution.reviewedItems).toBe(1);
    expect(f.reviewer.review).toHaveBeenCalledOnce();
    expect(f.prisma.translationUsageEvent.create).toHaveBeenCalledOnce();
    expect(f.prisma.translationJobItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({id:'item-2'})}));
    expect(f.prisma.translationJobItem.updateMany.mock.calls.every(([arg])=>arg.where.id==='item-2')).toBe(true);
  });
  it('reviews a lexical-only error but cannot mark the original valid or save an unsafe correction', async () => {
    const f = fixture({ status: 'NEEDS_REVIEW', translatedValue: 'Clay bowl' }, { approved: true, suggestedTranslation: 'Clay bowl 99' });
    await run(f);
    expect(f.reviewer.review).toHaveBeenCalledOnce();
    expect(f.prisma.translationJobItem.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'NEEDS_REVIEW', validationPassed: false, aiReviewPassed: false, aiReviewSuggestedTranslation: null,
        aiReviewIssues: expect.objectContaining({ correction: expect.objectContaining({ state: 'BLOCKED' }) }) }),
    }));
  });
  it('does not send markup errors, unresolved review claims or historical reviewed items to the provider', async () => {
    for (const overrides of [
      { status: 'NEEDS_REVIEW', sourceValue: '<p>Ciotola in ceramica</p>', translatedValue: 'Ceramic bowl' },
      { aiReviewErrorMessage: 'AI_REVIEW_IN_PROGRESS' }, { aiReviewedAt: new Date() }, { status: 'APPROVED' },
    ]) {
      const f = fixture(overrides);
      await run(f);
      expect(f.reviewer.review).not.toHaveBeenCalled();
      expect(f.prisma.translationUsageEvent.create).not.toHaveBeenCalled();
    }
  });
  it('losing a per-item claim makes no provider call', async () => {
    const f = fixture();
    f.prisma.translationJobItem.updateMany.mockResolvedValueOnce({ count: 0 });
    expect((await run(f)).reviewExecution.skippedConcurrent).toBe(1);
    expect(f.reviewer.review).not.toHaveBeenCalled();
  });
  it('never promotes a compliant contextual rule to auto approval', async () => {
    const f = fixture({ translatedValue: 'Ceramic bowl' }, { approved: true, score: 100,
      suggestedTranslation: null, context: { ...context, requiresHumanReview: true } });
    await run(f);
    expect(f.prisma.translationJobItem.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'NEEDS_REVIEW' }),
    }));
  });
  it('automatic review honors disabled shop setting', async () => {
    const f = fixture();
    f.job.shop.settings.enableAiReview = false;
    await f.service.reviewJob('shop-a.myshopify.com', 'job-1', { automatic: true });
    expect(f.reviewer.review).not.toHaveBeenCalled();
  });
});

describe('13C.1 first-open standard reviews',()=>{
  it('requires both automatic and historical consent and skips an already reviewed item',async()=>{
    for(const alreadyReviewed of [false,true]) {
      const f=fixture(alreadyReviewed?{aiReviewedAt:new Date()}:{});
      (f.prisma as any).translationWorkspaceEvent={findFirst:vi.fn().mockResolvedValue(null)};
      (f.job.shop.settings as any).aiReviewOnOpen=alreadyReviewed;
      await f.service.reviewJob('shop-a.myshopify.com','job-1',{itemId:'item-1',automatic:true,onOpen:true});
      expect(f.reviewer.review).not.toHaveBeenCalled();
    }
  });
  it('reviews eligible history with consent, preserving human approval',async()=>{
    const f=fixture();
    (f.prisma as any).translationWorkspaceEvent={findFirst:vi.fn().mockResolvedValue(null)};
    (f.job.shop.settings as any).aiReviewOnOpen=true;
    await f.service.reviewJob('shop-a.myshopify.com','job-1',{itemId:'item-1',automatic:true,onOpen:true});
    expect(f.reviewer.review).toHaveBeenCalledOnce();
    expect(f.prisma.translationJobItem.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({status:'NEEDS_REVIEW',aiReviewSuggestedTranslation:'Ceramic bowl'})}));
  });
});

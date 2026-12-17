import { describe, it, expect, vi } from 'vitest';
import { AutomaticApprovalService } from './automatic-approval.service.js';

const now = new Date('2026-12-13T20:00:00Z');
const policy = { enabled: true, mode: 'DEEPL', autoApprove: true, autoApproveStrict: true,
  autoPublish: false, approvalEnabledAt: new Date('2026-12-13T19:00:00Z') };
const field = { sourceDigest: 'digest', sourceValue: 'Ciao mondo', deletedAt: null,
  type: 'SINGLE_LINE_TEXT_FIELD', key: 'title',
  resource: { deletedAt: null, resourceType: 'BLOG' } };
const item = { id: 'item-1', status: 'VALIDATED', sourceDigest: 'digest', sourceValue: 'Ciao mondo',
  translatedValue: 'Hello world', validationPassed: true, validationErrors: 0,
  validationWarnings: 0, aiReviewedAt: null, aiReviewPassed: null, field };
const job = { id: 'job-1', shopId: 'shop-1', origin: 'MANUAL', automationKey: 'DEEPL_SCAN:run-1',
  provider: 'DEEPL', status: 'COMPLETED', createdAt: now,
  shop: { settings: { requireHumanReview: false, autoPublish: false } }, items: [item] };
function make(p = policy, j: any = job) {
  const tx = {
    automationPolicy: { findUnique: vi.fn().mockResolvedValue(p) },
    shopSettings: { findUnique: vi.fn().mockResolvedValue({ requireHumanReview: false, autoPublish: false }) },
    automationApprovalDecision: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
    translationJobItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = {
    translationJob: { findFirst: vi.fn().mockResolvedValue(j) },
    automationPolicy: { findUnique: vi.fn().mockResolvedValue(p) },
    $transaction: vi.fn().mockImplementation((fn: any) => fn(tx)),
  };
  return { service: new AutomaticApprovalService(prisma as any), prisma, tx };
}
describe('11F strict automatic approval', () => {
  it('respects existing merchant human review settings', async () => {
    const { service, tx } = make(policy, { ...job, shop: { settings: { requireHumanReview: true, autoPublish: false } } });
    expect((await service.evaluate('shop.myshopify.com', 'job-1')).attempted).toBe(false);
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
  });
  it('does not attempt approval without prior explicit opt in', async () => {
    const { service, tx } = make({ ...policy, autoApprove: false });
    expect(await service.evaluate('shop.myshopify.com', 'job-1')).toMatchObject({ attempted: false, approved: 0 });
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
  });
  it('rejects historical jobs created before activation', async () => {
    const { service, tx } = make({ ...policy, approvalEnabledAt: new Date('2026-12-13T21:00:00Z') });
    expect((await service.evaluate('shop.myshopify.com', 'job-1')).approved).toBe(0);
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
  });
  it('approves exactly one fully validated future DeepL item, with immutable audit', async () => {
    const { service, tx } = make();
    expect(await service.evaluate('shop.myshopify.com', 'job-1')).toMatchObject({ attempted: true, approved: 1 });
    expect(tx.translationJobItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: 'VALIDATED', validationWarnings: 0, validationPassed: true }),
      data: expect.objectContaining({ status: 'APPROVED', humanReviewedAt: null }),
    }));
    expect(tx.automationApprovalDecision.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ decision: 'APPROVED', itemId: 'item-1' }),
    }));
  });
  it('retains identical 11F checks when independent 11G consent is present', async () => {
    const { service, tx } = make({ ...policy, autoPublish: true, publicationEnabledAt: new Date('2026-12-13T19:30:00Z') } as typeof policy);
    expect(await service.evaluate('shop.myshopify.com','job-1')).toMatchObject({attempted:true,approved:1});
    expect(tx.automationApprovalDecision.create).toHaveBeenCalledOnce();
  });
  it('never approves an item with warnings or changed source', async () => {
    for (const alternate of [
      { ...item, validationWarnings: 1 },
      { ...item, field: { ...field, sourceDigest: 'new-digest' } },
      { ...item, field: { ...field, type: 'URI' } },
      { ...item, status: 'NEEDS_REVIEW' },
      { ...item, aiReviewedAt: now, aiReviewPassed: false },
    ]) {
      const { service, tx } = make(policy, { ...job, items: [alternate] });
      expect((await service.evaluate('shop.myshopify.com', 'job-1')).approved).toBe(0);
      expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
      expect(tx.automationApprovalDecision.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ decision: 'SKIPPED' }),
      }));
    }
  });
  it('does not approve when automatic AI review is enabled but not passed', async () => {
    const { service, tx } = make(policy, { ...job, shop: { settings: { requireHumanReview: false, autoPublish: false, enableAiReview: true } } });
    expect((await service.evaluate('shop.myshopify.com','job-1')).approved).toBe(0);
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
  });
  it('stops if kill switch changes while evaluating', async () => {
    const { service, tx } = make();
    tx.automationPolicy.findUnique.mockResolvedValue({ ...policy, autoApprove: false });
    expect((await service.evaluate('shop.myshopify.com', 'job-1')).approved).toBe(0);
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
  });
  it('rechecks the merchant review guard during item evaluation', async () => {
    const { service, tx } = make();
    tx.shopSettings.findUnique.mockResolvedValue({ requireHumanReview: true, autoPublish: false });
    expect((await service.evaluate('shop.myshopify.com', 'job-1')).approved).toBe(0);
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
  });
  it('never evaluates ordinary manual or Shopify webhook jobs', async () => {
    for (const j of [{ ...job, automationKey: null }, { ...job, origin: 'SHOPIFY_CHANGE' }]) {
      const { service, tx } = make(policy, j);
      expect((await service.evaluate('shop.myshopify.com', 'job-1')).attempted).toBe(false);
      expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
    }
  });
});

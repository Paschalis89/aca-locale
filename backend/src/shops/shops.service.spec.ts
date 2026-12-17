import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service.js';
import { ShopsService } from './shops.service.js';

const policy = { enabled: false, mode: 'DEEPL', autoApprove: true, autoApproveStrict: true, autoPublish: false, approvalEnabledAt: new Date(), lockedUntil: null };
const shop = { id: 'shop-1', status: 'ACTIVE', settings: { requireHumanReview: true, autoTranslate: false, autoPublish: false, enableAiReview: false }, automationPolicy: policy };
const domain = 'shop.myshopify.com';
function fixture(value: unknown = shop) {
  const tx = {
    shop: { findUnique: vi.fn().mockResolvedValue(value) },
    translationJob: { count: vi.fn().mockResolvedValue(0) },
    automationRun: { count: vi.fn().mockResolvedValue(0) },
    shopSettings: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ ...shop.settings, requireHumanReview: false }),
    },
  };
  const prisma = { $transaction: vi.fn().mockImplementation(fn => fn(tx)) };
  return { tx, prisma, service: new ShopsService(prisma as unknown as PrismaService) };
}
describe('12A shop human-review settings', () => {
  it('only accepts one boolean field, never an arbitrary shop or automation switch', async () => {
    const { service, prisma } = fixture();
    for (const body of [null, [], {}, { requireHumanReview: 'false' }, { requireHumanReview: false, shopId: 'other' }, { requireHumanReview: false, autoPublish: true }]) {
      await expect(service.updateReviewSettings(domain, body)).rejects.toThrow();
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('only enables automatic AI review for a configured active shop, without other mutations', async () => {
    const { service, tx } = fixture({ ...shop, aiConfiguration: { reviewProvider: 'ANTHROPIC', reviewModel: 'model' } });
    await service.updateReviewSettings(domain, { enableAiReview: true });
    expect(tx.shopSettings.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:{enableAiReview:true}}));
    const unavailable = fixture();
    await expect(unavailable.service.updateReviewSettings(domain, { enableAiReview: true })).rejects.toThrow();
    expect(unavailable.tx.shopSettings.updateMany).not.toHaveBeenCalled();
    await unavailable.service.updateReviewSettings(domain, { enableAiReview: false });
    expect(unavailable.tx.shopSettings.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:{enableAiReview:false}}));
    await expect(service.updateReviewSettings(domain, { enableAiReview: true, autoPublish: true })).rejects.toThrow();
  });
  it('saves only human review for the authenticated shop and keeps the policy unchanged', async () => {
    const { service, tx } = fixture();
    await expect(service.updateReviewSettings(domain, { requireHumanReview: false })).resolves.toMatchObject({ settings: { requireHumanReview: false, autoPublish: false } });
    expect(tx.shop.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { shopifyDomain: domain } }));
    expect(tx.shopSettings.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ shopId: 'shop-1', autoPublish: false, autoTranslate: false }), data: { requireHumanReview: false } }));
  });
  it('rejects relaxation unless scheduler is stopped, explicit 11F opt-in is saved, and global publication/translation are off', async () => {
    const alternatives = [null, { ...shop, automationPolicy: null }, { ...shop, automationPolicy: { ...policy, enabled: true } }, { ...shop, automationPolicy: { ...policy, autoApprove: false } }, { ...shop, automationPolicy: { ...policy, approvalEnabledAt: null } }, { ...shop, settings: { ...shop.settings, autoPublish: true } }, { ...shop, settings: { ...shop.settings, autoTranslate: true } }, { ...shop, automationPolicy: { ...policy, lockedUntil: new Date(Date.now() + 60_000) } }];
    for (const value of alternatives) {
      const { service, tx } = fixture(value);
      await expect(service.updateReviewSettings(domain, { requireHumanReview: false })).rejects.toThrow();
      expect(tx.shopSettings.updateMany).not.toHaveBeenCalled();
    }
  });
  it('blocks relaxation while a scan or job is running', async () => {
    for (const kind of ['translationJob', 'automationRun'] as const) {
      const { service, tx } = fixture();
      tx[kind].count.mockResolvedValue(1);
      await expect(service.updateReviewSettings(domain, { requireHumanReview: false })).rejects.toThrow();
      expect(tx.shopSettings.updateMany).not.toHaveBeenCalled();
    }
  });
  it('always permits restoring mandatory review and reports concurrent conflicts', async () => {
    const { service, tx } = fixture({ ...shop, automationPolicy: { ...policy, enabled: true } });
    tx.shopSettings.findUniqueOrThrow.mockResolvedValue(shop.settings);
    await expect(service.updateReviewSettings(domain, { requireHumanReview: true })).resolves.toMatchObject({ settings: { requireHumanReview: true } });
    expect(tx.shopSettings.updateMany).toHaveBeenCalledWith({ where: { shopId: 'shop-1' }, data: { requireHumanReview: true } });
    tx.shopSettings.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.updateReviewSettings(domain, { requireHumanReview: true })).rejects.toThrow();
  });
});

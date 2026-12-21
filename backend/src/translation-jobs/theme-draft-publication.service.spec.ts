import { createHmac } from 'node:crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';

const draftId = 'cmx7rfh4h00002bp88lqa592i';
const shop = 'aca.myshopify.com';
const receipt = {
  key: 'sections.title', digest: 'digest-sha', value: 'Ceramics of Amalfi',
  resourceGid: 'gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=191569199431',
  locale: 'en', token: 'claim-token',
};
const baseDraft = {
  id: draftId, shopId: 'shop-1', themeId: '191569199431',
  resourceGid: receipt.resourceGid, targetLocale: receipt.locale,
  status: 'PUBLISHING', updatedAt: new Date(),
  selectedFields: [{ key: receipt.key, digest: receipt.digest,
    translatedValue: receipt.value, validationPassed: true, itemStatus: 'APPROVED', publicationClaim: { token: receipt.token, previousStatus: 'NEEDS_REVIEW' } }],
};
function setup(draft = baseDraft) {
  const prisma = {
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-1' }) },
    themeTranslationDraft: {
      findFirst: vi.fn().mockResolvedValue(draft),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const config = { get: vi.fn().mockReturnValue('test-only-shopify-secret') };
  const service = new ThemeDraftTranslationService(prisma as any, config as any,
    {} as any, {} as any, {} as any);
  const timestamp = String(Date.now());
  const sign = (value: unknown) => createHmac('sha256', 'test-only-shopify-secret')
    .update(`${timestamp}\n${shop}\n${JSON.stringify({ draftId, receipt: value })}`).digest('hex');
  return { prisma, service, timestamp, sign };
}
describe('R4.8A.6 verified Shopify theme publication receipt', () => {
  it('refuses unsigned / forged client success', async () => {
    const { prisma, service, timestamp } = setup();
    await expect(service.recordPublication(shop, draftId, receipt, timestamp, 'f'.repeat(64)))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
  it('refuses modified approved text even when attested', async () => {
    const { prisma, service, timestamp, sign } = setup();
    const forged = { ...receipt, value: 'Different value' };
    await expect(service.recordPublication(shop, draftId, forged, timestamp, sign(forged)))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
  it('persists PUBLISHED only for a valid attested matching receipt', async () => {
    const { prisma, service, timestamp, sign } = setup();
    const result = await service.recordPublication(shop, draftId, receipt, timestamp, sign(receipt));
    expect(result.status).toBe('PUBLISHED');
    const arg = prisma.themeTranslationDraft.updateMany.mock.calls[0][0];
    expect(arg.where).toMatchObject({ shopId: 'shop-1', id: draftId });
    expect(arg.data.selectedFields[0].itemStatus).toBe('PUBLISHED');
    expect(arg.data.selectedFields[0].publishedAt).toEqual(expect.any(String));
  });
  it('optimistic concurrency prevents stale receipt writes', async () => {
    const { prisma, service, timestamp, sign } = setup();
    prisma.themeTranslationDraft.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.recordPublication(shop, draftId, receipt, timestamp, sign(receipt)))
      .rejects.toBeInstanceOf(ConflictException);
  });
});

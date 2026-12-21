import { createHmac } from 'node:crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';

const draftId = 'cmx7rfh4h00002bp88lqa592i';
const shop = 'aca.myshopify.com';
const field = { key: 'sections.title', digest: 'abc', sourceValue: 'Ceramiche della Costiera', contentType: 'TEXT' as const };
const draft = { id: draftId, shopId: 's1', themeId: '191569199431', resourceGid: 'gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=191569199431', sourceLocale: 'it', targetLocale: 'en', resourceType: 'ONLINE_STORE_THEME_JSON_TEMPLATE', status: 'DRAFT', selectedFields: [{ key: field.key, digest: field.digest }], updatedAt: new Date() };

function setup() {
  const prisma = {
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 's1' }) },
    themeTranslationDraft: {
      findFirst: vi.fn().mockResolvedValue({ ...draft, selectedFields: [{ ...draft.selectedFields[0] }] }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockImplementation(async ({ data }) => ({ id: draftId, ...data })),
    },
  };
  const translate = vi.fn().mockResolvedValue({ text: 'Amalfi Coast ceramics', provider: 'DEEPL', billedCharacters: 23 });
  const providers = { getProvider: vi.fn().mockReturnValue({ translate }) };
  const validator = { validate: vi.fn().mockReturnValue({ passed: true, issues: [], version: 'test' }) };
  const glossary = { resolveRulesForText: vi.fn().mockResolvedValue([]) };
  const config = { get: vi.fn().mockReturnValue('test-only-shopify-secret') };
  const service = new ThemeDraftTranslationService(prisma as any, config as any, providers as any, validator as any, glossary as any);
  const timestamp = String(Date.now());
  const signature = createHmac('sha256', 'test-only-shopify-secret')
    .update(`${timestamp}\n${shop}\n${JSON.stringify({ draftId, field })}`).digest('hex');
  return { service, prisma, translate, timestamp, signature };
}

describe('ThemeDraftTranslationService isolated one-field DeepL workflow', () => {
  it('requires a valid gateway proof; never translates a forged source', async () => {
    const { service, translate, timestamp } = setup();
    await expect(service.translateNext(shop, draftId, { field }, timestamp, 'f'.repeat(64))).rejects.toBeInstanceOf(ForbiddenException);
    expect(translate).not.toHaveBeenCalled();
  });
  it('rejects stale digests without calling DeepL', async () => {
    const { service, translate, timestamp, signature } = setup();
    const invalid = { ...field, digest: 'stale' };
    const signed = createHmac('sha256', 'test-only-shopify-secret')
      .update(`${timestamp}\n${shop}\n${JSON.stringify({ draftId, field: invalid })}`).digest('hex');
    await expect(service.translateNext(shop, draftId, { field: invalid }, timestamp, signed)).rejects.toBeInstanceOf(ConflictException);
    expect(translate).not.toHaveBeenCalled();
  });
  it('persists validation and requires review; never creates a TranslationJob', async () => {
    const { service, prisma, translate, timestamp, signature } = setup();
    await service.translateNext(shop, draftId, { field }, timestamp, signature);
    expect(translate).toHaveBeenCalledOnce();
    expect(prisma.themeTranslationDraft.update).toHaveBeenCalledOnce();
    const update = prisma.themeTranslationDraft.update.mock.calls[0][0];
    expect(update.data.selectedFields[0]).toMatchObject({ itemStatus: 'NEEDS_REVIEW', validationPassed: true, provider: 'DEEPL' });
    expect(update.data.status).toBe('NEEDS_REVIEW');
    expect((prisma as any).translationJob).toBeUndefined();
  });
  it('never sends a discarded or published field back to DeepL', async () => {
    const {service,prisma,translate,timestamp,signature}=setup();
    prisma.themeTranslationDraft.findFirst.mockResolvedValueOnce({...draft,selectedFields:[{...draft.selectedFields[0],itemStatus:'DISCARDED'}]});
    await expect(service.translateNext(shop,draftId,{field},timestamp,signature)).rejects.toBeInstanceOf(ConflictException);
    prisma.themeTranslationDraft.findFirst.mockResolvedValueOnce({...draft,selectedFields:[{...draft.selectedFields[0],itemStatus:'PUBLISHED'}]});
    await expect(service.translateNext(shop,draftId,{field},timestamp,signature)).rejects.toBeInstanceOf(ConflictException);
    expect(translate).not.toHaveBeenCalled();
    expect(prisma.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
  it('refuses review of any unvalidated field', async () => {
    const { service, prisma } = setup();
    prisma.themeTranslationDraft.findFirst.mockResolvedValueOnce({ ...draft, status: 'NEEDS_REVIEW', selectedFields: [{ key: field.key, digest: field.digest, itemStatus: 'VALIDATION_FAILED', validationPassed: false }] });
    await expect(service.review(shop, draftId, field.key, 'APPROVE')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
});

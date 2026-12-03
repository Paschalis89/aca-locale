import { ConflictException, BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { ThemeTranslationDraftsService } from './theme-translation-drafts.service.js';

const input = {
  themeId: '191569199431', targetLocale: 'en',
  resourceGid: 'gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=191569199431',
  selectedFields: [{ key: 'section.title', digest: 'abc-123' }],
};
function setup(createImpl = async () => ({ id: 'draft-1', status: 'DRAFT' })) {
  const prisma = {
    shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-1', sourceLocale: 'it', languages: [{ language: { locale: 'en' } }] }) },
    themeTranslationDraft: { create: vi.fn().mockImplementation(createImpl), findMany: vi.fn() },
  };
  return { prisma, service: new ThemeTranslationDraftsService(prisma as any) };
}

describe('ThemeTranslationDraftsService (inert isolation)', () => {
  it('creates only a DRAFT row, never a TranslationJob or queue item', async () => {
    const { prisma, service } = setup();
    await service.create('shop.myshopify.com', input);
    expect(prisma.themeTranslationDraft.create).toHaveBeenCalledOnce();
    const createArg = prisma.themeTranslationDraft.create.mock.calls[0][0];
    expect(createArg.data).toMatchObject({ shopId: 'shop-1', themeId: input.themeId, status: 'DRAFT', targetLocale: 'en' });
    expect(createArg.data.selectedFields).toEqual(input.selectedFields);
  });
  it('rejects a GID not belonging to the declared theme', async () => {
    const { service, prisma } = setup();
    await expect(service.create('shop.myshopify.com', { ...input, themeId: '203404116295' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.themeTranslationDraft.create).not.toHaveBeenCalled();
  });
  it('rejects duplicate keys without writing', async () => {
    const { service, prisma } = setup();
    await expect(service.create('shop.myshopify.com', { ...input, selectedFields: [...input.selectedFields, ...input.selectedFields] })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.themeTranslationDraft.create).not.toHaveBeenCalled();
  });
  it('returns a conflict for duplicate theme resource drafts', async () => {
    const error = new Prisma.PrismaClientKnownRequestError('unique conflict', { code: 'P2002', clientVersion: '7.9.1' });
    const { service } = setup(async () => { throw error; });
    await expect(service.create('shop.myshopify.com', input)).rejects.toBeInstanceOf(ConflictException);
  });
});

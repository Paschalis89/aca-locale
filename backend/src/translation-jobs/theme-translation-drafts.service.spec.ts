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
    translationWorkspaceEvent: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
    themeTranslationDraft: { create: vi.fn().mockImplementation(createImpl), findMany: vi.fn(), findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn() },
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

describe('Theme draft workspace history',()=>{
  it('keeps older archived and restored drafts accessible without duplicates',async()=>{
    const {prisma,service}=setup();
    prisma.translationWorkspaceEvent.findMany.mockResolvedValue([{workId:'recent'},{workId:'older'}]);
    const old={id:'older',createdAt:new Date('2026-10-01')};
    const recent={id:'recent',createdAt:new Date('2026-12-01')};
    prisma.themeTranslationDraft.findMany.mockResolvedValueOnce([recent]).mockResolvedValueOnce([old]);
    expect(await service.list('shop.myshopify.com')).toEqual([recent,old]);
    expect(prisma.translationWorkspaceEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{shopId:'shop-1',kind:'THEME',action:{in:['ARCHIVE','RESTORE']}},distinct:['workId']}));
    expect(prisma.themeTranslationDraft.findMany).toHaveBeenNthCalledWith(2,expect.objectContaining({where:{shopId:'shop-1',id:{in:['older']}}}));
  });
});

it('appends fresh keys without changing published fields or using a second draft', async () => {
  const err = new Prisma.PrismaClientKnownRequestError('unique conflict', { code: 'P2002', clientVersion: '7.9.1' });
  const {prisma,service}=setup(async()=>{throw err;});
  const old={...input, id:'draft-1',resourceType:'ONLINE_STORE_THEME_JSON_TEMPLATE',status:'PUBLISHED', updatedAt:new Date(), selectedFields:[{key:'old',digest:'abc',itemStatus:'PUBLISHED',translatedValue:'Historic'}]};
  prisma.themeTranslationDraft.findFirst.mockResolvedValue(old);
  prisma.themeTranslationDraft.updateMany.mockResolvedValue({count:1});
  await service.create('shop.myshopify.com',input);
  expect(prisma.themeTranslationDraft.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:{status:'PARTIAL_REVIEW',selectedFields:[...old.selectedFields,...input.selectedFields]}}));
});

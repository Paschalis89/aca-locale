import { TranslationJobsService } from './translation-jobs.service.js';

const shop = {
  id: 'shop-1',
  sourceLocale: 'it',
  status: 'ACTIVE',
  aiConfiguration: {
    translationProvider: 'DEEPL',
    translationModel: null,
    fallbackProvider: null,
    fallbackModel: null,
    reviewProvider: null,
    reviewModel: null,
  },
  settings: { autoTranslate: true },
  languages: [{ language: { locale: 'en' }, published: true }],
};

const candidate = (digest: string) => ({
  status: 'MISSING',
  field: {
    id: 'field-1',
    sourceLocale: 'it',
    sourceValue: 'Vasi',
    sourceDigest: digest,
    resource: { resourceType: 'PRODUCT', shopifyResourceId: 'gid://product/1' },
  },
});

function mockDb(existing: { fieldId: string; sourceDigest: string }[], digest = 'digest-1') {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ pg_advisory_xact_lock: null }]),
    translationState: { findMany: vi.fn().mockResolvedValue([candidate(digest)]), count: vi.fn().mockResolvedValue(0) },
    translationJobItem: { findMany: vi.fn().mockResolvedValue(existing.map((claim, index) => ({...claim, id: 'existing-'+index, jobId: 'old-job', status: 'APPROVED'}))) },
    translationJob: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'new-job', totalItems: 1 }),
    },
  };
  const prisma = {
    shop: { findUnique: vi.fn().mockResolvedValue(shop) },
    translationChangeEvent: { findFirst: vi.fn().mockResolvedValue({ id: 'change-1' }) },
    translationJob: { findUnique: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  return { tx, prisma, service: new TranslationJobsService(prisma as any) };
}

describe('TranslationJobsService snapshot deduplication', () => {
  it('manual jobs skip active candidates for the same source snapshot', async () => {
    const { service, tx } = mockDb([{ fieldId: 'field-1', sourceDigest: 'digest-1' }]);
    await expect(service.create('shop.myshopify.com', {
      targetLocale: 'en', resourceTypes: ['PRODUCT'], maxItems: 1,
    } as any)).rejects.toThrow('Eligible translation fields are already assigned to existing jobs.');
    expect(tx.translationJob.create).not.toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
  });

  it('manual jobs can translate a newer source digest', async () => {
    const { service, tx } = mockDb([{ fieldId: 'field-1', sourceDigest: 'old-digest' }]);
    await service.create('shop.myshopify.com', {
      targetLocale: 'en', resourceTypes: ['PRODUCT'], maxItems: 1,
    } as any);
    expect(tx.translationJob.create).toHaveBeenCalledOnce();
  });

  it('re-reads assigned items after admission; a later batch gets only new fields', async () => {
    const {service,tx,prisma}=mockDb([]);
    const rows=[candidate('digest-1'),...['field-2','field-3'].map(id=>({
      ...candidate('digest-1'),field:{...candidate('digest-1').field,id},
    }))];
    tx.translationState.findMany.mockResolvedValue(rows);
    const claims:any[]=[];
    tx.translationJobItem.findMany.mockImplementation(async()=>claims);
    tx.translationJob.create.mockImplementation(async ({data}:any)=>{
      const jobId='job-'+claims.length;
      for(const row of data.items.create) claims.push({...row,id:row.fieldId,jobId});
      return {id:jobId,totalItems:data.totalItems};
    });
    let completed=Promise.resolve();
    prisma.$transaction.mockImplementation(callback=>{
      const next=completed.then(()=>callback(tx));
      completed=next.then(()=>undefined,()=>undefined);
      return next;
    });
    const body={targetLocale:'en',resourceTypes:['PRODUCT'],maxItems:2};
    const results=await Promise.all([service.create('shop.myshopify.com',body),service.create('shop.myshopify.com',body)]);
    expect(results.map(r=>r.totalItems)).toEqual([2,1]);
    expect(claims.map(c=>c.fieldId)).toEqual(['field-1','field-2','field-3']);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.translationJob.create).toHaveBeenCalledTimes(2);
    await expect(service.create('shop.myshopify.com',body)).rejects.toThrow('Eligible translation fields are already assigned');
  });

  it('automatic jobs respect an active manual candidate for the same digest', async () => {
    const { service, tx } = mockDb([{ fieldId: 'field-1', sourceDigest: 'digest-1' }]);
    const result = await service.createFromShopifyChange('shop.myshopify.com', {
      changeEventId: 'change-1', resourceType: 'PRODUCT',
      shopifyResourceId: 'gid://product/1', targetLocale: 'en',
    });
    expect(result).toMatchObject({ created: false, reason: 'SOURCE_SNAPSHOT_ALREADY_JOBBED' });
    expect(tx.translationJob.create).not.toHaveBeenCalled();
  });

  it('automatic jobs re-check webhook idempotency after taking the lock', async () => {
    const { service, tx } = mockDb([]);
    tx.translationJob.findUnique.mockResolvedValue({ id: 'prior-job', totalItems: 1 });
    const result = await service.createFromShopifyChange('shop.myshopify.com', {
      changeEventId: 'change-1', resourceType: 'PRODUCT',
      shopifyResourceId: 'gid://product/1', targetLocale: 'en',
    });
    expect(result).toMatchObject({ created: false, reason: 'DUPLICATE_CHANGE_EVENT', jobId: 'prior-job' });
    expect(tx.translationJob.create).not.toHaveBeenCalled();
  });
});

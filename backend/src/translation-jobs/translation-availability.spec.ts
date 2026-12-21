import { describe, it, expect, vi } from 'vitest';
import { TranslationJobsService } from './translation-jobs.service.js';

const scope = { type: 'COLLECTION', locale: 'en' };
function setup(uris: number, texts = 0) {
  const pending = Array.from({ length: uris + texts }, (_, i) => ({
    status: i % 2 ? 'OUTDATED' : 'MISSING',
    field: {
      id: 'field' + i,
      sourceDigest: 'current',
      type: i < uris ? 'URI' : 'SINGLE_LINE_TEXT_FIELD',
      key: i < uris ? 'handle' : 'title',
      resource: {
        shopifyResourceId: 'gid://shopify/Collection/' + (i + 1),
        fields: [{ sourceValue: 'Vietri' }],
      },
    },
  }));
  const items = vi.fn().mockResolvedValue([
    { fieldId: 'field0', sourceDigest: 'current' },
    { fieldId: 'field1', sourceDigest: 'old' },
  ]);
  const states = vi
    .fn()
    .mockResolvedValueOnce(pending)
    .mockImplementation(({ where }) =>
      pending.filter((p) => where.fieldId?.in.includes(p.field.id)),
    );
  const tx = {
    translationState: {
      findMany: states,
      count: vi.fn(({ where }) => (where.status === 'EMPTY_SOURCE' ? 2 : 48)),
    },
    translationJobItem: { findMany: items },
  };
  const db = {
    shop: {
      findUnique: vi
        .fn()
        .mockResolvedValue({
          id: 's',
          sourceLocale: 'it',
          languages: [{ language: { locale: 'en' } }],
        }),
    },
    $transaction: vi.fn(async (fn) => fn(tx)),
  };
  return {
    service: new TranslationJobsService(db as never),
    db,
    items,
    states,
  };
}
describe('12K · availability before creating a job', () => {
  it('explains 59 fields, 48 translated, 9 URI, 2 empty, no job', async () => {
    const { service, items, db, states } = setup(9);
    const report = await service.availability('shop.myshopify.com', scope);
    expect(report.counts).toEqual({
      uri: 9,
      assigned: 0,
      translated: 48,
      available: 0,
      empty: 2,
    });
    expect(report.textTotal).toBe(48);
    expect(report.translatedText).toBe(48);
    expect(report.fields).toHaveLength(9);
    expect(report.fields.every((row) => row.category === 'uri')).toBe(true);
    expect(items).not.toHaveBeenCalled();
    expect(db.shop.findUnique.mock.calls[0][0].where.shopifyDomain).toBe(
      'shop.myshopify.com',
    );
    expect(states.mock.calls[0][0].where.field).toEqual({
      sourceLocale: 'it',
      deletedAt: null,
      resource: {
        shopId: 's',
        resourceType: { in: ['COLLECTION'] },
        deletedAt: null,
      },
    });
  });
  it('uses the same digest, target and blocking states as job admission', async () => {
    const { service, items } = setup(0, 3);
    const report = await service.availability('shop', scope);
    expect(report.counts).toMatchObject({ available: 2, assigned: 1 });
    expect(report.textTotal).toBe(51);
    expect(report.fields.map((f) => f.category)).toEqual([
      'assigned',
      'available',
      'available',
    ]);
    const where = items.mock.calls[0][0].where;
    expect(where.job).toEqual({ shopId: 's', targetLocale: 'en' });
    expect(where.status.in).toContain('APPROVED');
    expect(where.status.in).not.toContain('REJECTED');
  });
  it('keeps targeted predicates and limits details to a page', async () => {
    const { service, states } = setup(12);
    const product = 'gid://shopify/Product/14';
    const report = await service.availability('shop', {
      ...scope,
      type: 'PRODUCT',
      product,
      page: '2',
      group: 'uri',
    });
    expect(report.fields.length).toBe(2);
    expect(report.pages).toBe(2);
    for (const [query] of states.mock.calls)
      expect(query.where.field.resource.shopifyResourceId).toBe(product);
  });
  it.each([
    { product: '' },
    { product: 'gid://shopify/Product/14' },
    { type: 'PRODUCT', product: '14' },
    { group: 'unexpected' },
    { locale: 'it' },
    { locale: 'de' },
    { page: '-1' },
  ])('rejects invalid scope %o before reading states', async (extra) => {
    const { service, db } = setup(0);
    await expect(
      service.availability('shop', { ...scope, ...extra }),
    ).rejects.toThrow();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

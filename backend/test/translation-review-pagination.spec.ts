import { describe, expect, it, vi } from 'vitest';
import { TranslationJobsService } from '../src/translation-jobs/translation-jobs.service.js';

describe('ACA Locale review queue pagination', () => {
  it('queries only the authenticated shop and applies filters to database', async () => {
    const prisma = {
      shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-a' }) },
      translationJobItem: { groupBy: vi.fn().mockResolvedValue([{ status: "VALIDATED", _count: { _all: 47 } }]),
        count: vi.fn().mockResolvedValue(47),
        findMany: vi.fn().mockResolvedValue([{ id: 'item-1' }]),
      },
      $transaction: vi.fn(async (queries) => Promise.all(queries)),
    } as any;
    const result = await new TranslationJobsService(prisma).reviewQueue('shop-a.myshopify.com', {
      page: '2', limit: '30', locale: 'en', resourceType: 'PRODUCT', status: 'VALIDATED', search: 'ceramic',
    });
    expect(result).toMatchObject({ total: 47, page: 2, pages: 2 });
    expect(prisma.translationJobItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 30, skip: 30, where: expect.objectContaining({
        job: { shopId: 'shop-a', targetLocale: 'en' }, status: { in: ['VALIDATED'] },
      }),
    }));
  });
  it('keeps ALL restricted to actionable statuses, scoped to the authenticated shop', async () => {
    const prisma = {
      shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-a' }) },
      translationJobItem: { groupBy: vi.fn().mockResolvedValue([{ status: "VALIDATED", _count: { _all: 47 } }]), count: vi.fn().mockResolvedValue(2), findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (queries) => Promise.all(queries)),
    } as any;
    await new TranslationJobsService(prisma).reviewQueue('shop-a.myshopify.com', { status: 'ALL' });
    expect(prisma.translationJobItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ job: { shopId: 'shop-a' }, status: { in: ['VALIDATED', 'NEEDS_REVIEW'] } }),
    }));
  });
  it.each(['APPROVED', 'PUBLISHED', 'REJECTED'])('allows explicit history status %s for the authenticated shop', async (status) => {
    const prisma = {
      shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-a' }) },
      translationJobItem: { groupBy: vi.fn().mockResolvedValue([{ status: "VALIDATED", _count: { _all: 47 } }]), count: vi.fn().mockResolvedValue(1), findMany: vi.fn().mockResolvedValue([{ id: 'item-1' }]) },
      $transaction: vi.fn(async (queries) => Promise.all(queries)),
    } as any;
    const result = await new TranslationJobsService(prisma).reviewQueue('shop-a.myshopify.com', { status, search: '11593966518599' });
    expect(result.total).toBe(1);
    expect(prisma.translationJobItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ job: { shopId: 'shop-a' }, status: { in: [status] } }),
    }));
  });
  it('rejects unsupported history status before querying items', async () => {
    const prisma = {
      shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-a' }) },
      translationJobItem: { groupBy: vi.fn().mockResolvedValue([{ status: "VALIDATED", _count: { _all: 47 } }]), count: vi.fn(), findMany: vi.fn() },
    } as any;
    await expect(new TranslationJobsService(prisma).reviewQueue('shop-a.myshopify.com', { status: 'FAILED' })).rejects.toThrow('Invalid review status');
    expect(prisma.translationJobItem.count).not.toHaveBeenCalled();
  });
  it('rejects invalid page sizes before issuing database queries', async () => {
    const prisma = {
      shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-a' }) },
      translationJobItem: { groupBy: vi.fn().mockResolvedValue([{ status: "VALIDATED", _count: { _all: 47 } }]), count: vi.fn() },
    } as any;
    await expect(new TranslationJobsService(prisma).reviewQueue('shop-a.myshopify.com', { limit: '10000' })).rejects.toThrow();
    expect(prisma.translationJobItem.count).not.toHaveBeenCalled();
  });
  it('calculates status counts within search and shop scope, independent of the displayed status and page', async () => {
    const prisma = {
      shop: { findUnique: vi.fn().mockResolvedValue({ id: 'shop-a' }) },
      translationJobItem: {
        count: vi.fn().mockResolvedValue(1),
        findMany: vi.fn().mockResolvedValue([{ id: 'item-1' }]),
        groupBy: vi.fn().mockResolvedValue([{ status: 'VALIDATED', _count: { _all: 47 } }, { status: 'APPROVED', _count: { _all: 3 } }]),
      },
      $transaction: vi.fn(async queries => Promise.all(queries)),
    } as any;
    const result = await new TranslationJobsService(prisma).reviewQueue('shop-a.myshopify.com', { status: 'APPROVED', locale:'en', resourceType:'PAGE', search:'job-1', sort:'priority' });
    expect(result.counts).toEqual({ VALIDATED:47, NEEDS_REVIEW:0, APPROVED:3, PUBLISHED:0, REJECTED:0, PUBLICATION_ATTENTION:1 });
    const where = prisma.translationJobItem.groupBy.mock.calls[0][0].where;
    expect(where).toMatchObject({ job:{shopId:'shop-a',targetLocale:'en'}, field:{ resource:{resourceType:'PAGE'} }, status:{in:['VALIDATED','NEEDS_REVIEW','APPROVED','PUBLISHED','REJECTED']} });
    expect(where.OR).toContainEqual({jobId:'job-1'});
    expect(where.OR).toContainEqual({approvedValue:{contains:'job-1',mode:'insensitive'}});
    expect(prisma.translationJobItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status:{in:['APPROVED']} }),
      orderBy: expect.arrayContaining([{ status:'desc' }, { validationErrors:'desc' }]),
      include: expect.objectContaining({ approvalDecision:expect.anything(), publicationDecision:expect.anything() }),
    }));
  });

});

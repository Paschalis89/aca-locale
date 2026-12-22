import { describe, it, expect, vi } from 'vitest';
import { TranslationJobsService } from './translation-jobs.service.js';

describe('12X job list summary', () => {
  it('scopes names to the shop and deduplicates exact resource IDs without returning field bodies', async () => {
    const item = (id: string, title?: string) => ({
      field: { resource: { resourceType: 'ARTICLE', shopifyResourceId: id, fields: title ? [{sourceValue:title}] : [] } },
    });
    const first = { id:'recent', status:'COMPLETED', items:[item('gid://shopify/Article/1','Same title'),item('gid://shopify/Article/1','Same title'),item('gid://shopify/Article/2','Same title')] };
    const older = { id:'older', status:'COMPLETED', items:[item('gid://shopify/Article/3',' x'.repeat(500)),item('gid://shopify/Article/4')] };
    const findMany = vi.fn().mockResolvedValue([first,...Array.from({length:15},(_,i)=>({id:'job-'+i,items:[]})),older]);
    const prisma = {shop:{findUnique:vi.fn().mockResolvedValue({id:'shop-1'})},translationJob:{findMany}};
    const rows = await new TranslationJobsService(prisma as any).findAll('shop.myshopify.com');
    expect(prisma.shop.findUnique).toHaveBeenCalledWith({where:{shopifyDomain:'shop.myshopify.com'},select:{id:true}});
    expect(findMany).toHaveBeenCalledOnce();
    expect(findMany).toHaveBeenCalledWith({where:{shopId:'shop-1'},orderBy:{createdAt:'desc'},include:{items:{where:{field:{resource:{shopId:'shop-1'}}},select:{field:{select:{resource:{select:{resourceType:true,shopifyResourceId:true,fields:{where:{key:'title',deletedAt:null},select:{sourceValue:true},take:1}}}}}}}}});
    expect(rows[0].resourceSummary).toHaveLength(2);
    expect(rows[0].resourceSummary.map(r=>r.title)).toEqual(['Same title','Same title']);
    expect(rows.at(-1)?.resourceSummary[0].title?.length).toBe(300);
    expect(rows.at(-1)?.resourceSummary[1].title).toBeNull();
    expect(rows.every(row=>!('items' in row))).toBe(true);
  });
  it('does not query the job list for an unknown shop', async()=>{
    const prisma={shop:{findUnique:vi.fn().mockResolvedValue(null)},translationJob:{findMany:vi.fn()}};
    await expect(new TranslationJobsService(prisma as any).findAll('unknown')).rejects.toThrow('Shop is not registered.');
    expect(prisma.translationJob.findMany).not.toHaveBeenCalled();
  });
});

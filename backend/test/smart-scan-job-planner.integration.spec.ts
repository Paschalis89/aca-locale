import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { TranslationJobsService } from '../src/translation-jobs/translation-jobs.service.js';

const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('12P PostgreSQL concurrent job admission',()=>{
  it('two simultaneous jobs cannot claim the same active field snapshot',async()=>{
    const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:url!})});
    const domain=`qa-${randomUUID()}.myshopify.com`;
    const locale='qa-'+randomUUID().slice(0,8);
    let shopId:string|undefined,languageId:string|undefined;
    try {
      const language=await prisma.language.create({data:{locale,name:'Planner QA'}});languageId=language.id;
      const shop=await prisma.shop.create({data:{shopifyDomain:domain,sourceLocale:'it',
        languages:{create:{languageId,published:true}}}});shopId=shop.id;
      const resource=await prisma.translationResource.create({data:{shopId,resourceType:'ARTICLE',shopifyResourceId:'gid://shopify/Article/1',
        fields:{create:Array.from({length:3},(_,i)=>({key:'field'+i,type:'TEXT',sourceLocale:'it',sourceValue:'Test '+i,sourceDigest:'digest'+i,
          states:{create:{targetLocale:locale,status:'MISSING'}}}))}}});
      const service=new TranslationJobsService(prisma as never);
      const body={targetLocale:locale,resourceTypes:['ARTICLE'],maxItems:2};
      const before=await service.availability(domain,{locale,type:'ARTICLE',group:'resources'});
      expect(before.counts.available).toBe(3);
      const outcomes=await Promise.all([service.create(domain,body),service.create(domain,body)]);
      expect(outcomes.map(j=>j.totalItems).sort()).toEqual([1,2]);
      const rows=await prisma.translationJobItem.findMany({where:{job:{shopId,targetLocale:locale},field:{resourceId:resource.id}}});
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map(i=>i.fieldId+':'+i.sourceDigest)).size).toBe(3);
      const after=await service.availability(domain,{locale,type:'ARTICLE',group:'resources'});
      expect(after.counts).toMatchObject({available:0,assigned:3});
      expect(after.planner.metrics.duplicates).toBe(0);
      await expect(service.create(domain,body)).rejects.toThrow('Eligible translation fields are already assigned');
    } finally {
      if(shopId) await prisma.shop.delete({where:{id:shopId}});
      if(languageId) await prisma.language.delete({where:{id:languageId}});
      await prisma.$disconnect();
    }
  },30000);
});

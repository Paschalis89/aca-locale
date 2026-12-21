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
  it('12V selected resources stay exact, tenant-scoped and deduplicated under concurrent admission',async()=>{
    const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:url!})});
    const domain=`qa-${randomUUID()}.myshopify.com`;
    const otherDomain=`qa-${randomUUID()}.myshopify.com`;
    const locale='qa-'+randomUUID().slice(0,8);
    let shopId:string|undefined,otherId:string|undefined,languageId:string|undefined;
    try {
      const language=await prisma.language.create({data:{locale,name:'12V QA'}});languageId=language.id;
      const shop=await prisma.shop.create({data:{shopifyDomain:domain,sourceLocale:'it',languages:{create:{languageId,published:true}}}});shopId=shop.id;
      const other=await prisma.shop.create({data:{shopifyDomain:otherDomain,sourceLocale:'it',languages:{create:{languageId,published:true}}}});otherId=other.id;
      const gid=(n:number)=>'gid://shopify/Article/'+n;
      const add=async(owner:string,n:number)=>prisma.translationResource.create({data:{shopId:owner,resourceType:'ARTICLE',shopifyResourceId:gid(n),
        fields:{create:[
          {key:'title',type:'TEXT',sourceLocale:'it',sourceValue:'Title '+n,sourceDigest:'title'+n,states:{create:{targetLocale:locale,status:'MISSING'}}},
          {key:'body_html',type:'TEXT',sourceLocale:'it',sourceValue:'Body '+n,sourceDigest:'body'+n,states:{create:{targetLocale:locale,status:'MISSING'}}},
          {key:'handle',type:'URI',sourceLocale:'it',sourceValue:'handle-'+n,sourceDigest:'url'+n,states:{create:{targetLocale:locale,status:'MISSING'}}},
        ]}}});
      for(const n of [1,2,3])await add(shop.id,n);
      await add(other.id,1);await add(other.id,4);
      const service=new TranslationJobsService(prisma as never);
      const scope={locale,type:'ARTICLE'};
      const before=await service.availability(domain,{...scope,group:'resources-needs-work'});
      expect(before.resources.map(r=>r.gid)).toEqual([gid(1),gid(2),gid(3)]);
      const detail=await service.availability(domain,{...scope,group:'resource-fields',resource:gid(2)});
      expect(detail.fields).toHaveLength(3);
      expect(detail.fields.every(f=>f.gid===gid(2))).toBe(true);
      const foreign=await service.availability(domain,{...scope,group:'resource-fields',resource:gid(4)});
      expect(foreign.fields).toHaveLength(0);
      const body={targetLocale:locale,resourceTypes:['ARTICLE'],maxItems:2,shopifyResourceIds:[gid(1),gid(3)]};
      await expect(service.create(domain,{...body,shopifyResourceIds:[]})).rejects.toThrow('Invalid selected Shopify content scope');
      await expect(service.create(domain,{...body,shopifyResourceIds:[gid(4)]})).rejects.toThrow('No eligible');
      const jobs=await Promise.all([service.create(domain,body),service.create(domain,body)]);
      expect(jobs.map(j=>j.totalItems)).toEqual([2,2]);
      const rows=await prisma.translationJobItem.findMany({where:{job:{shopId:shop.id,targetLocale:locale}},include:{field:{include:{resource:true}}}});
      expect(rows).toHaveLength(4);
      expect(new Set(rows.map(i=>i.fieldId+':'+i.sourceDigest)).size).toBe(4);
      expect(rows.every(i=>i.field.type!=='URI'&&i.field.resource.shopId===shop.id&&body.shopifyResourceIds.includes(i.field.resource.shopifyResourceId))).toBe(true);
      const after=await service.availability(domain,{...scope,group:'resources-needs-work'});
      expect(after.resources.map(r=>r.gid)).toEqual([gid(2)]);
      expect(after.counts).toMatchObject({available:2,assigned:4,uri:3});
      const assigned=await service.availability(domain,{...scope,group:'resources-assigned'});
      expect(assigned.resources.map(r=>r.gid)).toEqual([gid(1),gid(3)]);
      await expect(service.create(domain,body)).rejects.toThrow('Eligible translation fields are already assigned');
      expect(await prisma.translationJob.count({where:{shopId:other.id}})).toBe(0);
    } finally {
      if(shopId)await prisma.shop.delete({where:{id:shopId}});
      if(otherId)await prisma.shop.delete({where:{id:otherId}});
      if(languageId)await prisma.language.delete({where:{id:languageId}});
      await prisma.$disconnect();
    }
  },30000);
});

import {randomUUID} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../src/generated/prisma/client.js';
import {AutomationPolicyService} from '../src/translation-jobs/automation-policy.service.js';

const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13A: isolated PostgreSQL interval, provenance and history',()=>{
 it('persists custom intervals and actors, rejects invalid ones, paginates terminal runs by shop',async()=>{
  const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:2})});
  const domains=[`qa-${randomUUID()}.myshopify.com`,`qa-${randomUUID()}.myshopify.com`];
  try{
   const [shop,other]=await Promise.all(domains.map(shopifyDomain=>prisma.shop.create({data:{shopifyDomain,sourceLocale:'it',settings:{create:{requireHumanReview:true}}}})));
   const policy=new AutomationPolicyService(prisma as never,{} as never,{} as never,{} as never);
   await policy.save(shop.shopifyDomain,{scope:'SELECTED',resourceTypes:['ARTICLE'],mode:'DETECT',intervalHours:8,enabled:false,autoApprove:false,autoApproveStrict:true,autoPublish:false,targetLocale:'en'});
   for(const hours of [1,8,168])expect((await prisma.automationPolicy.update({where:{shopId:shop.id},data:{intervalHours:hours}})).intervalHours).toBe(hours);
   for(const hours of [0,169])await expect(prisma.automationPolicy.update({where:{shopId:shop.id},data:{intervalHours:hours}})).rejects.toThrow();
   const base={reason:'SCHEDULED',resourceTypes:['ARTICLE'],targetLocale:'en'};
   await prisma.automationRun.createMany({data:[...Array.from({length:26},()=>({...base,shopId:shop.id,status:'SUCCESS'})),{...base,shopId:shop.id,status:'FAILED'},{...base,shopId:shop.id,status:'RUNNING'},{...base,shopId:other.id,status:'SUCCESS'}]});
   const first=await policy.runHistory(shop.shopifyDomain,{page:'1',limit:'25'});
   const last=await policy.runHistory(shop.shopifyDomain,{page:'2',limit:'25'});
   expect(first).toMatchObject({total:27,pages:2,active:1});expect(first.items).toHaveLength(25);expect(last.items).toHaveLength(2);
   expect(new Set([...first.items,...last.items].map(r=>r.id)).size).toBe(27);
   expect([...(await policy.runHistory(shop.shopifyDomain,{status:'FAILED'})).items].map(r=>r.status)).toEqual(['FAILED']);
   const resource=await prisma.translationResource.create({data:{shopId:shop.id,resourceType:'ARTICLE',shopifyResourceId:'gid://shopify/Article/1'}});
   const field=await prisma.translationField.create({data:{resourceId:resource.id,key:'title',type:'TEXT',sourceLocale:'it',sourceValue:'Ciao',sourceDigest:'qa'}});
   const job=await prisma.translationJob.create({data:{shopId:shop.id,sourceLocale:'it',targetLocale:'en',origin:'MANUAL',status:'COMPLETED',totalItems:1,items:{create:{fieldId:field.id,status:'PUBLISHED',sourceDigest:'qa',sourceValue:'Ciao',publishedAt:new Date()}}},include:{items:true}});
   const id=job.items[0].id;
   expect(job.items[0].publicationActor).toBeNull();
   for(const publicationActor of ['MANUAL','AUTOMATIC','RECONCILED'])expect((await prisma.translationJobItem.update({where:{id},data:{publicationActor}})).publicationActor).toBe(publicationActor);
   await expect(prisma.translationJobItem.update({where:{id},data:{publicationActor:'INVENTED'}})).rejects.toThrow();
  }finally{await prisma.shop.deleteMany({where:{shopifyDomain:{in:domains}}});await prisma.$disconnect();}
 },30000);
});

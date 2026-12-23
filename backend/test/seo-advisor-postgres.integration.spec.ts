import {randomUUID} from 'node:crypto';
import {describe,expect,it,vi} from 'vitest';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../src/generated/prisma/client.js';
import {TranslationJobsService} from '../src/translation-jobs/translation-jobs.service.js';
import {SeoAdvisorService} from '../src/translation-jobs/seo-advisor.service.js';
import {TranslationScannerService} from '../src/translation-scanner/translation-scanner.service.js';
import {TranslationValidatorService} from '../src/translation-validation/translation-validator.service.js';
import {generateText} from 'ai';
vi.mock('ai',()=>({generateText:vi.fn()}));
const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13D.2 real PostgreSQL, fake provider',()=>{
 it('isolates shop and exact metaobject, saves usage and report, blocks replay, and marks changed source stale',async()=>{
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:5})});
  const domain='qa-'+randomUUID()+'.myshopify.com',other='qa-'+randomUUID()+'.myshopify.com',shopIds:string[]=[];
  try{
   const language=await db.language.upsert({where:{locale:'en'},create:{locale:'en',name:'English'},update:{}});
   const shop=await db.shop.create({data:{shopifyDomain:domain,sourceLocale:'it',languages:{create:{languageId:language.id}},aiConfiguration:{create:{reviewProvider:'OPENAI',reviewModel:'qa-fake'}},usagePricingProfile:{create:{rules:{'OPENAI:qa-fake':{inputPerMillionUsd:2,outputPerMillionUsd:4}}}}}});
   shopIds.push(shop.id);
   const otherShop=await db.shop.create({data:{shopifyDomain:other,sourceLocale:'it'}});shopIds.push(otherShop.id);
   const scanner=new TranslationScannerService(db as never);
   const gid='gid://shopify/Metaobject/100';
   const scan=(id:string,digest='d1')=>({resourceType:'METAOBJECT',targetLocale:'en',completeScan:false,scopedResourceId:id,resources:[{resourceId:id,content:[{key:'seo_title',locale:'it',type:'SINGLE_LINE_TEXT_FIELD',value:'Ceramica di Vietri',digest}],translations:[]}]});
   await scanner.sync(domain,scan('gid://shopify/Metaobject/101'));
   await scanner.sync(other,scan(gid));
   const scoped=await scanner.sync(domain,scan(gid));
   expect(scoped.resources).toBe(1);
   const states=await db.translationState.findMany({where:{field:{resource:{shopId:shop.id,deletedAt:null},deletedAt:null}},include:{field:{include:{resource:true}}}});
   expect(states).toHaveLength(2);
   const state=states.find(s=>s.field.resource.shopifyResourceId===gid)!;
   const jobs=new TranslationJobsService(db as never);
   for(const group of ['resources','resources-needs-work','resource-fields']){
    const report=await jobs.availability(domain,{locale:'en',type:'METAOBJECT',resource:gid,group});
    expect(report.planner.resources.total).toBe(1);
    expect(report.resource).toBe(gid);
    expect([...report.resources,...report.fields].map(row=>row.gid)).toEqual([gid]);
   }
   expect((await jobs.inspectField(domain,{locale:'en',type:'METAOBJECT',resource:gid,fieldId:state.fieldId})).sourceValue).toBe('Ceramica di Vietri');
   await expect(jobs.inspectField(domain,{locale:'en',type:'METAOBJECT',resource:'gid://shopify/Metaobject/101',fieldId:state.fieldId})).rejects.toThrow();
   const registry={getModel:vi.fn(()=>({})),getProviderAvailability:()=>[{provider:'openai',configured:true}]};
   const glossary={resolveRulesForText:async()=>[]};
   const service=new SeoAdvisorService(db as never,registry as never,glossary as never,new TranslationValidatorService());
   await expect(service.get(other,state.id)).rejects.toThrow();
   const first=await service.get(domain,state.id);
   expect(first.eligible).toBe(true);
   expect(first.analyses).toEqual([]);
   expect(generateText).not.toHaveBeenCalled();
   const request={stateId:state.id,fingerprint:first.fingerprint,previousAttemptId:null,confirmProviderUsage:true};
   await expect(service.analyze(domain,{...request,confirmProviderUsage:false})).rejects.toThrow();
   await expect(service.analyze(domain,{...request,fingerprint:'stale'})).rejects.toThrow();
   vi.mocked(generateText).mockResolvedValue({text:JSON.stringify({suggestedText:'Vietri ceramics',observations:['Titolo più naturale.'],keywordIdeas:['Vietri ceramics']}),usage:{inputTokens:100,outputTokens:20}} as never);
   const outcomes=await Promise.allSettled([service.analyze(domain,request),service.analyze(domain,request)]);
   expect(outcomes.filter(o=>o.status==='fulfilled')).toHaveLength(1);
   expect(generateText).toHaveBeenCalledTimes(1);
   const saved=await service.get(domain,state.id);
   expect(saved.analyses[0]).toMatchObject({current:true,status:'COMPLETED',inputTokens:100,outputTokens:20,estimatedCostUsd:0.00028,report:{suggestedText:'Vietri ceramics'}});
   await expect(service.analyze(domain,{...request,previousAttemptId:saved.analyses[0].id})).rejects.toThrow('SEO_AI_RATE_LIMIT');
   await scanner.sync(domain,scan(gid,'d2'));
   expect((await service.get(domain,state.id)).analyses[0].current).toBe(false);
   expect(await db.translationUsageEvent.count({where:{shopId:shop.id,stage:'SEO_OPTIMIZATION'}})).toBe(1);
   expect(await db.translationJob.count({where:{shopId:shop.id}})).toBe(0);
   const expanded=scan(gid,'d2');
   const fields=[
    ['title','SINGLE_LINE_TEXT_FIELD','Titolo'],['short_description','MULTI_LINE_TEXT_FIELD','Descrizione breve'],
    ['description','RICH_TEXT_FIELD',JSON.stringify({type:'root',children:[{type:'paragraph',children:[{type:'text',value:'Descrizione'}]}]})],
    ['hero_image','FILE_REFERENCE','gid://shopify/MediaImage/12'],['status','SINGLE_LINE_TEXT_FIELD','ACTIVE'],
    ['ticketing_type','SINGLE_LINE_TEXT_FIELD','IN_PERSON'],['seo_description','SINGLE_LINE_TEXT_FIELD','Descrizione SEO'],
   ];
   expanded.resources[0].content.push(...fields.map(([key,type,value])=>({key,locale:'it',type,value,digest:'d-'+key})));
   await scanner.sync(domain,expanded);
   const availability=await jobs.availability(domain,{locale:'en',type:'METAOBJECT',resource:gid,group:'resources'});
   expect(availability.counts).toMatchObject({available:5,excluded:3});
   for(const ids of [undefined,[gid,'gid://shopify/Metaobject/101']])await expect(jobs.create(domain,{targetLocale:'en',resourceTypes:['METAOBJECT'],shopifyResourceIds:ids})).rejects.toThrow();
   const job=await jobs.create(domain,{targetLocale:'en',resourceTypes:['METAOBJECT'],shopifyResourceIds:[gid],maxItems:100});
   expect(job.totalItems).toBe(5);
   const admitted=await db.translationJobItem.findMany({where:{jobId:job.id},include:{field:{include:{resource:true}}}});
   expect(admitted.map(i=>i.field.key).sort()).toEqual(['description','seo_description','seo_title','short_description','title']);
   expect(admitted.every(i=>i.field.resource.shopId===shop.id&&i.field.resource.shopifyResourceId===gid)).toBe(true);
  }finally{await db.shop.deleteMany({where:{id:{in:shopIds}}});await db.$disconnect();}
 },30000);
});

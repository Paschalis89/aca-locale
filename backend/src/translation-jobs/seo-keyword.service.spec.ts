import {describe,expect,it,vi,beforeEach} from 'vitest';
import {generateText} from 'ai';
import {SeoKeywordService} from './seo-keyword.service.js';
vi.mock('ai',()=>({generateText:vi.fn()}));
const scope={locale:'en',country:'US',marketId:'market-a'};
const keyword={phrase:'Vietri ceramics',role:'PRIMARY',intent:'COMMERCIAL'};
const report={resources:[{resourceId:'resource-a',priority:'HIGH',reason:'Motivo',action:'Azione',keywords:[keyword]}],clusters:[],gaps:[]};
function setup(){
 const runs:any[]=[],events:any[]=[],mappings:any[]=[];
 const shop={id:'shop-a',status:'ACTIVE',sourceLocale:'it',languages:[{primary:false,language:{locale:'en'}}],markets:[{id:'market-a',name:'USA',status:'ACTIVE'}],aiConfiguration:{reviewProvider:'OPENAI',reviewModel:'qa-fake'}};
 const field={key:'seo_title',sourceValue:'Ceramica di Vietri',sourceDigest:'d1',states:[{status:'TRANSLATED',translatedValue:'Vietri ceramics'}]};
 const resource={id:'resource-a',resourceType:'METAOBJECT',shopifyResourceId:'gid://shopify/Metaobject/1',fields:[field]};
 const match=(row:any,where:any)=>Object.entries(where).every(([k,v])=>typeof v==='object'&&v!==null?true:row[k]===v);
 const db:any={
  shop:{findUnique:vi.fn(async({where}:any)=>where.shopifyDomain==='shop-a.myshopify.com'?shop:null)},
  translationResource:{findMany:vi.fn(async()=>[resource]),findFirst:vi.fn(async()=>resource)},
  seoKeywordMapping:{
   findMany:vi.fn(async({where}:any)=>mappings.filter(r=>match(r,where))),
   findUnique:vi.fn(async({where}:any)=>mappings.find(r=>match(r,where.shopId_resourceId_locale_country_marketId))),
   create:vi.fn(async({data}:any)=>{const row={id:'map-'+mappings.length,revision:1,updatedAt:new Date(),...data};mappings.push(row);return row;}),
   update:vi.fn(async({where,data}:any)=>{const r=mappings.find(r=>r.id===where.id);Object.assign(r,{keywords:data.keywords,revision:r.revision+1,updatedAt:new Date()});return r;}),
   upsert:vi.fn(async({where,create,update}:any)=>{const r=mappings.find(r=>match(r,where.shopId_resourceId_locale_country_marketId));return r?db.seoKeywordMapping.update({where:{id:r.id},data:update}):db.seoKeywordMapping.create({data:create});}),
  },
  seoKeywordStrategyRun:{findMany:vi.fn(async({where}:any)=>runs.filter(r=>match(r,where)).reverse()),findFirst:vi.fn(async({where}:any)=>runs.filter(r=>match(r,where)).at(-1)),count:vi.fn(async()=>0),create:vi.fn(async({data}:any)=>{const r={id:'run-'+runs.length,report:null,createdAt:new Date(),...data};runs.push(r);return r;}),update:vi.fn(async({where,data}:any)=>Object.assign(runs.find(r=>r.id===where.id),data))},
  translationUsageEvent:{findMany:vi.fn(async()=>events),count:vi.fn(async()=>events.length),create:vi.fn(async({data}:any)=>{const r={id:'evt-'+events.length,...data};events.push(r);return r;}),update:vi.fn(async({where,data}:any)=>Object.assign(events.find(r=>r.id===where.id),data))},
  usagePricingProfile:{findUnique:vi.fn(async()=>({version:1,rules:{'OPENAI:qa-fake':{inputPerMillionUsd:2,outputPerMillionUsd:4}}}))},
  $transaction:vi.fn(async(fn:any)=>fn(db)),$queryRaw:vi.fn(async()=>[]),
 };
 const registry={getModel:vi.fn(()=>({})),getProviderAvailability:()=>[{provider:'openai',configured:true}]};
 return {service:new SeoKeywordService(db,registry as never),db,runs,events,mappings,field};
}
describe('13D.4 persisted keyword strategy',()=>{
 beforeEach(()=>vi.resetAllMocks());
 it('does not call providers on reads, rejects invalid shop/market/selection, saves mapping with optimistic revision',async()=>{
  const {service,mappings,db}=setup(),domain='shop-a.myshopify.com';
  const d=await service.get(domain,scope,['resource-a']);
  expect(d.resources).toHaveLength(1);
  expect(db.translationResource.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({shopId:'shop-a',deletedAt:null})}));
  await expect(service.get('other',scope)).rejects.toThrow('KEYWORD_SHOP_UNAVAILABLE');
  await expect(service.get(domain,{...scope,marketId:'other'})).rejects.toThrow('KEYWORD_MARKET_UNAVAILABLE');
  await expect(service.get(domain,scope,['resource-other'])).rejects.toThrow('KEYWORD_RESOURCE_UNAVAILABLE');
  await service.save(domain,{scope,resourceId:'resource-a',expectedRevision:0,keywords:[keyword]});
  expect(mappings).toHaveLength(1);
  expect((await service.get(domain,scope)).mappings[0].coverage[0]).toMatchObject({occurrences:1,checkedFields:1});
  expect((await service.get(domain,{...scope,country:'GB'})).mappings).toEqual([]);
  await expect(service.save(domain,{scope,resourceId:'resource-a',expectedRevision:0,keywords:[]})).rejects.toThrow('KEYWORD_MAPPING_CHANGED');
  await service.save(domain,{scope,resourceId:'resource-a',expectedRevision:1,keywords:[]});
  expect(mappings[0]).toMatchObject({keywords:[],revision:2});
  expect(generateText).not.toHaveBeenCalled();
 });
 it('requires explicit consent, reserves usage once, persists report, applies only current confirmed proposal and never auto-applies',async()=>{
  const {service,mappings,events,field}=setup(),domain='shop-a.myshopify.com';
  const d=await service.get(domain,scope,['resource-a']);
  const request={scope,selected:['resource-a'],fingerprint:d.fingerprint,previousAttemptId:null,confirmProviderUsage:true};
  await expect(service.analyze(domain,{...request,confirmProviderUsage:false})).rejects.toThrow('KEYWORD_CONFIRM_USAGE');
  await expect(service.analyze(domain,{...request,fingerprint:'old'})).rejects.toThrow('KEYWORD_CONTEXT_CHANGED');
  vi.mocked(generateText).mockResolvedValue({text:JSON.stringify(report),usage:{inputTokens:100,outputTokens:20}} as never);
  const result=await service.analyze(domain,request);
  expect(result.runs[0]).toMatchObject({current:true,status:'COMPLETED',estimatedCostUsd:0.00028,report});
  expect(events[0]).toMatchObject({stage:'SEO_KEYWORD_STRATEGY',success:true,usageKnown:true});
  expect(mappings).toEqual([]);
  await expect(service.analyze(domain,request)).rejects.toThrow('KEYWORD_ATTEMPT_CHANGED');
  await expect(service.apply(domain,{scope,confirmMapping:true,runId:result.runs[0].id,fingerprint:d.fingerprint,resourceIds:['other']})).rejects.toThrow();
  const apply={scope,confirmMapping:true,runId:result.runs[0].id,fingerprint:d.fingerprint,resourceIds:['resource-a']};
  field.sourceDigest='d2';
  await expect(service.apply(domain,apply)).rejects.toThrow('KEYWORD_PROPOSAL_CHANGED');
  field.sourceDigest='d1';
  await service.apply(domain,apply);
  expect(mappings[0].keywords).toEqual([keyword]);
  await expect(service.apply(domain,apply)).rejects.toThrow('KEYWORD_PROPOSAL_CHANGED');
  expect(generateText).toHaveBeenCalledOnce();
 });
 it('records invalid output and unknown costs without retry',async()=>{
  const {service,events,runs}=setup(),domain='shop-a.myshopify.com';
  const d=await service.get(domain,scope,['resource-a']);
  vi.mocked(generateText).mockResolvedValue({text:'bad',usage:{}} as never);
  await expect(service.analyze(domain,{scope,selected:['resource-a'],fingerprint:d.fingerprint,previousAttemptId:null,confirmProviderUsage:true})).rejects.toThrow('KEYWORD_AI_INVALID_RESPONSE');
  expect(events[0]).toMatchObject({success:false,usageKnown:false,estimatedCostMicrousd:null});
  expect(runs[0]).toMatchObject({status:'FAILED',report:null});
 });
});

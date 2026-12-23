import {describe,expect,it,vi,beforeEach} from 'vitest';
import {generateText} from 'ai';
import {SeoAdvisorService} from './seo-advisor.service.js';
vi.mock('ai',()=>({generateText:vi.fn()}));
function setup(){
 const field={key:'seo_title',type:'SINGLE_LINE_TEXT_FIELD',sourceValue:'Ceramica di Vietri',sourceDigest:'d1',sourceLocale:'it',resource:{resourceType:'METAOBJECT',shopifyResourceId:'gid://shopify/Metaobject/100',fields:[]}};
 const state={id:'state-a',status:'MISSING',targetLocale:'en',translatedValue:null,field};
 const shop={id:'shop-a',status:'ACTIVE',sourceLocale:'it',languages:[{primary:false,language:{locale:'en'}}]};
 const analyses:any[]=[],events:any[]=[];
 const prisma:any={
  shop:{findUnique:vi.fn(async()=>shop)},seoKeywordMapping:{findMany:vi.fn(async()=>[])},translationState:{findFirst:vi.fn(async()=>state)},
  aiConfiguration:{findUnique:vi.fn(async()=>({reviewProvider:'OPENAI',reviewModel:'qa-fake'}))},
  usagePricingProfile:{findUnique:vi.fn(async()=>({version:1,rules:{'OPENAI:qa-fake':{inputPerMillionUsd:2,outputPerMillionUsd:4}}}))},
  seoOptimizationAnalysis:{
   findMany:vi.fn(async()=>analyses.slice().reverse()),findFirst:vi.fn(async()=>analyses.at(-1)),count:vi.fn(async()=>0),
   create:vi.fn(async({data}:any)=>{const a={id:'attempt-'+analyses.length,createdAt:new Date(),finishedAt:null,report:null,...data};analyses.push(a);return a;}),
   update:vi.fn(async({where,data}:any)=>Object.assign(analyses.find(a=>a.id===where.id),data)),
  },
  translationUsageEvent:{
   count:vi.fn(async()=>events.length),findMany:vi.fn(async()=>events),
   create:vi.fn(async({data}:any)=>{const e={id:'event-'+events.length,...data};events.push(e);return e;}),
   update:vi.fn(async({where,data}:any)=>Object.assign(events.find(e=>e.id===where.id),data)),
  },
  $queryRaw:vi.fn(async()=>[]),$transaction:vi.fn(async(fn:any)=>fn(prisma)),
 };
 const validator={validate:vi.fn(()=>({passed:true,issues:[]}))};
 const registry={getModel:vi.fn(()=>({})),getProviderAvailability:()=>[{provider:'openai',configured:true}]};
 const advisor=new SeoAdvisorService(prisma,registry as never,{resolveRulesForText:async()=>[]} as never,validator as never);
 return {field,state,shop,prisma,advisor,analyses,events,validator};
}
const domain='shop-a.myshopify.com';
describe('SEO advisor persisted review',()=>{
 beforeEach(()=>vi.resetAllMocks());
 it('read-only history, explicit consent, replay and stale contexts',async()=>{
  const {advisor,prisma,field,events,validator}=setup();
  const first=await advisor.get(domain,'state-a');
  expect(first.eligible).toBe(true);
  expect(prisma.translationState.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({id:'state-a',field:{deletedAt:null,resource:{shopId:'shop-a',deletedAt:null}}})}));
  const request={stateId:'state-a',fingerprint:first.fingerprint,previousAttemptId:null,confirmProviderUsage:true};
  await expect(advisor.analyze(domain,{...request,confirmProviderUsage:false})).rejects.toThrow('SEO_CONFIRM_USAGE');
  await expect(advisor.analyze(domain,{...request,fingerprint:'wrong'})).rejects.toThrow('SEO_CONTEXT_CHANGED');
  expect(generateText).not.toHaveBeenCalled();
  vi.mocked(generateText).mockResolvedValue({text:JSON.stringify({suggestedText:'Vietri ceramics',observations:['Titolo più naturale.'],keywordIdeas:['Vietri ceramics']}),usage:{inputTokens:100,outputTokens:20}} as never);
  const completed=await advisor.analyze(domain,request);
  expect(completed.analyses[0]).toMatchObject({status:'COMPLETED',current:true,estimatedCostUsd:0.00028,report:{suggestedText:'Vietri ceramics',validation:{passed:true}}});
  expect(events).toHaveLength(1);expect(events[0].stage).toBe('SEO_OPTIMIZATION');
  expect(validator.validate).toHaveBeenCalledOnce();
  await expect(advisor.analyze(domain,request)).rejects.toThrow('SEO_ATTEMPT_CHANGED');
  await expect(advisor.analyze(domain,{...request,previousAttemptId:completed.analyses[0].id})).rejects.toThrow('SEO_AI_RATE_LIMIT');
  field.sourceDigest='d2';
  expect((await advisor.get(domain,'state-a')).analyses[0].current).toBe(false);
  expect(generateText).toHaveBeenCalledOnce();
 });
 it('records malformed output and unknown costs without retry',async()=>{
  const {advisor,events,analyses}=setup();
  const first=await advisor.get(domain,'state-a');
  vi.mocked(generateText).mockResolvedValue({text:'invalid JSON',usage:{inputTokens:undefined,outputTokens:undefined}} as never);
  await expect(advisor.analyze(domain,{stateId:'state-a',fingerprint:first.fingerprint,previousAttemptId:null,confirmProviderUsage:true})).rejects.toThrow('SEO_AI_INVALID_RESPONSE');
  expect(events[0]).toMatchObject({success:false,usageKnown:false,estimatedCostMicrousd:null});
  expect(analyses[0]).toMatchObject({status:'FAILED',report:null});
  expect(generateText).toHaveBeenCalledOnce();
 });
 it('never sends URL fields or missing shop fields to provider',async()=>{
  const {advisor,field,prisma}=setup();
  field.key='handle';
  const first=await advisor.get(domain,'state-a');
  expect(first.eligible).toBe(false);
  await expect(advisor.analyze(domain,{stateId:'state-a',fingerprint:first.fingerprint,previousAttemptId:null,confirmProviderUsage:true})).rejects.toThrow('SEO_NOT_ELIGIBLE_OR_CONFIGURED');
  prisma.translationState.findFirst.mockResolvedValue(null);
  await expect(advisor.get(domain,'other-state')).rejects.toThrow('SEO_FIELD_UNAVAILABLE');
  expect(generateText).not.toHaveBeenCalled();
 });
});

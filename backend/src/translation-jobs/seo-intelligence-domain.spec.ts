import {describe,it,expect} from 'vitest';
import {finding,chooseAiFindings,parseAdvisorReply,parsePolicy,parseTaskChange,nextRun,reserveEstimate,readiness,keywordEvidence} from './seo-intelligence-domain.js';
const resource={resourceId:'resource-1',gid:'gid://shopify/Product/1',resourceType:'PRODUCT',title:'Ceramica'};
const f=finding(resource,'TRANSLATION','seo_title','HIGH',{status:'MISSING'},'Translate','Missing');
describe('SEO Intelligence deterministic guards',()=>{
 it('no fake score and stable issue identity',()=>{
  expect(readiness(0,0)).toBeNull();expect(readiness(3,2)).toBe(67);
  expect(finding({...resource,title:'New'},'TRANSLATION','seo_title','LOW',{},'Other','Other').evidenceKey).toBe(f.evidenceKey);
  expect(chooseAiFindings(Array.from({length:40},(_,i)=>finding({...resource,resourceId:String(i)},'SCAN','title','MEDIUM',{},'A','B')))).toHaveLength(16);
 });
 it('restricts AI task references and prevents downgrading a critical local issue',()=>{
  const item={evidenceKey:f.evidenceKey,priority:'LOW',impact:'MEDIUM',reason:'Motivo',action:'Azione'};
  expect(parseAdvisorReply(JSON.stringify({summary:'Sintesi',recommendations:[item]}),[f]).recommendations[0].priority).toBe('HIGH');
  expect(()=>parseAdvisorReply(JSON.stringify({summary:'Sintesi',recommendations:[{...item,evidenceKey:'foreign'}]}),[f])).toThrow();
  expect(()=>parseAdvisorReply(JSON.stringify({summary:'Sintesi',recommendations:[item,item]}),[f])).toThrow();
 });
 it('requires explicit scheduled consent, positive cap and no Google in prelaunch',()=>{
  const body={mode:'PRE_LAUNCH',useGsc:false,frequency:'WEEKLY',enabled:true,monthlyCapCents:500,expectedVersion:0,confirmProviderUsage:true};
  expect(parsePolicy(body).enabled).toBe(true);
  for(const edit of [{confirmProviderUsage:false},{monthlyCapCents:0},{frequency:'MANUAL'},{useGsc:true}])expect(()=>parsePolicy({...body,...edit})).toThrow();
  expect(nextRun('MONTHLY',new Date('2026-01-01T00:00:00Z'))?.toISOString()).toBe('2026-01-31T00:00:00.000Z');
  expect(nextRun('MANUAL')).toBeNull();
  expect(()=>parseTaskChange({status:'VERIFIED',expectedVersion:1,note:''})).toThrow();
  expect(parseTaskChange({status:'VERIFIED',expectedVersion:1,note:'Checked manually'}).status).toBe('VERIFIED');
 });
 it('calculates a bounded planning reserve and uses literal keyword matching only',()=>{
  expect(reserveEstimate('aaa','bb',{inputPerMillionUsd:2,outputPerMillionUsd:4})).toBe(16906);
  expect(keywordEvidence(resource,[{phrase:'Vietri ceramics',role:'PRIMARY',intent:'COMMERCIAL'}],['Italian ceramics'],false)?.kind).toBe('KEYWORD_COVERAGE');
  expect(keywordEvidence(resource,[],[],true)).toBeNull();
 });
});

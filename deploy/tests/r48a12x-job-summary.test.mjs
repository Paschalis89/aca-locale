import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const service=readFileSync('backend/src/translation-jobs/translation-jobs.service.ts','utf8');
const src=readFileSync('app/routes/app._index.tsx','utf8');
const start=service.indexOf('  async findAll(shopifyDomain: string)');
const end=service.indexOf('  /** Server-side, tenant-scoped review queue.',start);
assert.ok(start>0&&end>start);
// Execute the actual read method with an isolated fake Prisma, not a second implementation.
const method=service.slice(start,end);
const js=stripTypeScriptTypes('export class IsolatedService { prisma: any; constructor(prisma: any) {this.prisma=prisma;} '+method+' }');
const {IsolatedService}=await import('data:text/javascript,'+encodeURIComponent('class NotFoundException extends Error {}\n'+js));
test('12X list reads names for every shop job using one read-only query and excludes item contents',async()=>{
  let query, lookup, reads=0;
  const item=(gid,title)=>({field:{resource:{shopifyResourceId:gid,resourceType:'ARTICLE',fields:title?[{sourceValue:title}]:[]}}});
  const data=Array.from({length:18},(_,i)=>({id:'j'+i,status:'COMPLETED',items:[item('gid://shopify/Article/'+i,'Title '+i)]}));
  data[17].items.push(item('gid://shopify/Article/17','Title 17'),item('gid://shopify/Article/18',null),item('gid://shopify/Article/19','X'.repeat(500)));
  const prisma={shop:{findUnique:async arg=>(lookup=arg,{id:'shop-1'})},translationJob:{findMany:async arg=>(query=arg,reads++,data)}};
  const rows=await new IsolatedService(prisma).findAll('shop.myshopify.com');
  assert.equal(reads,1);assert.deepEqual(lookup.where,{shopifyDomain:'shop.myshopify.com'});assert.deepEqual(query.where,{shopId:'shop-1'});
  assert.deepEqual(query.include.items.where,{field:{resource:{shopId:'shop-1'}}});
  assert.deepEqual(query.include.items.select.field.select.resource.select.fields,{where:{key:'title',deletedAt:null},select:{sourceValue:true},take:1});
  assert.equal(rows.length,18);
  assert.deepEqual(rows[17].resourceSummary.map(r=>r.title),['Title 17',null,'X'.repeat(300)]);
  assert.ok(rows.every(row=>!('items' in row)));
  assert.doesNotMatch(method,/\.create\(|\.update\(|\.delete\(|enqueue|translationsRegister/);
});
test('12X missing shop fails closed before reading the list',async()=>{
  const prisma={shop:{findUnique:async()=>null},translationJob:{findMany:async()=>assert.fail('unscoped read')}};
  await assert.rejects(new IsolatedService(prisma).findAll('unknown'),/Shop is not registered/);
});
test('12X summary search is independent of the recent-detail limit; navigation is explicit and full width',()=>{
  assert.match(src,/const standardResources=\(job:TranslationJob\)=>job.resourceSummary/);
  assert.match(src,/standardResources\(job\).flatMap\(r=>\[r.title,r.resourceId/);
  assert.doesNotMatch(src,/setSelectedJobId\(current=>preserveSelection/);
  assert.match(src,/if\(request!==jobsRequest.current\)return/);
  assert.match(src,/const request=\+\+jobDetailRequest.current/);
  assert.match(src,/selectedJobIdRef.current="";selectedThemeDraftRef.current=null/);
  assert.match(src,/openThemeReview\(draft.id,status==="DISCARDED"\?"REJECTED":status,field.key\)/);
  assert.match(src,/openStandardReview\(selectedJob.id,item.id,item.status\)/);
});

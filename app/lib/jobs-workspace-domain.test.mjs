import test from 'node:test';
import assert from 'node:assert/strict';
import {countJobFields,jobLifecycle,matchesJobLifecycle,jobCreationOrigin,groupJobFields,lifecycleLabel} from './jobs-workspace-domain.ts';

test('100% processed is not concluded if a review or publication remains',()=>{
  const counts=countJobFields(['NEEDS_REVIEW','APPROVED','PUBLISHED','REJECTED']);
  const summary=jobLifecycle('COMPLETED',4,counts);
  assert.equal(summary.processed,4);assert.equal(summary.state,'REVIEW');
  assert.equal(summary.review,1);assert.equal(summary.approved,1);assert.equal(summary.published,1);
  assert.ok(matchesJobLifecycle('COMPLETED',summary,'REVIEW'));
  assert.ok(matchesJobLifecycle('COMPLETED',summary,'PUBLISH'));
  assert.ok(!matchesJobLifecycle('COMPLETED',summary,'DONE'));
  assert.ok(matchesJobLifecycle('COMPLETED',summary,'RAW:COMPLETED'));
});
test('both resource kinds can reach a terminal lifecycle with published and discarded fields',()=>{
  for(const [status,counts] of [['COMPLETED',{PUBLISHED:3,REJECTED:1}],['PUBLISHED',{PUBLISHED:3,DISCARDED:1}]]){
    const summary=jobLifecycle(status,4,counts);
    assert.equal(summary.state,'DONE');assert.equal(summary.published,3);assert.equal(summary.discarded,1);
  }
  assert.equal(jobLifecycle('NEEDS_REVIEW',1,{DISCARDED:1}).state,'DONE');
  assert.equal(jobLifecycle('COMPLETED',1,{APPROVED:1}).state,'PUBLISH');
});
test('pending, execution, failure and cancellation are distinct; publication interlock is attention',()=>{
  assert.equal(jobLifecycle('DRAFT',2,{PENDING:2}).state,'PENDING');
  assert.equal(jobLifecycle('COMPLETED',1,{GENERATED:1}).state,'PENDING');
  assert.equal(jobLifecycle('QUEUED',2,{PENDING:2}).state,'ACTIVE');
  assert.equal(jobLifecycle('TRANSLATING',1,{NEEDS_REVIEW:1}).state,'ACTIVE');
  assert.equal(jobLifecycle('PARTIAL_REVIEW',2,{NEEDS_REVIEW:1,VALIDATION_FAILED:1}).state,'ATTENTION');
  assert.equal(jobLifecycle('PUBLISHING',1,{APPROVED:1}).state,'ATTENTION');
  assert.equal(jobLifecycle('FAILED',1,{FAILED:1}).state,'ATTENTION');
  assert.equal(jobLifecycle('CANCELLED',2,{PENDING:2}).state,'CANCELLED');
});
test('missing, incomplete, negative, non-integer or future counts never fabricate success',()=>{
  for(const counts of [undefined,{}, {PUBLISHED:1}, {PUBLISHED:3,FAILED:-1},{PUBLISHED:1.5,REJECTED:0.5},{OTHER:2}]) {
    const s=jobLifecycle('COMPLETED',2,counts);
    assert.equal(s.state,'VERIFY');assert.equal(s.verified,false);assert.equal(s.published,null);assert.equal(s.processed,null);
    assert.ok(!matchesJobLifecycle('COMPLETED',s,'DONE'));
  }
  assert.equal(jobLifecycle('COMPLETED',0,{}).state,'VERIFY');
});
test('resource groups use exact identity, never duplicate titles or unknown identities',()=>{
  const item=(id,gid,title,key='body_html')=>({id,status:'PUBLISHED',sourceValue:'Snapshot',field:{key,resource:{shopifyResourceId:gid,resourceType:'ARTICLE',fields:title?[{sourceValue:title}]:[]}}});
  const result=groupJobFields([item('1','gid://shopify/Article/1','Same'),item('2','gid://shopify/Article/2','Same'),item('3','gid://shopify/Article/1','Same'),item('4',undefined,null),item('5',undefined,null),item('6','gid://shopify/Article/3',null,'title')]);
  assert.equal(result.length,5);assert.deepEqual(result[0].items.map(i=>i.id),['1','3']);assert.equal(result[1].title,'Same');assert.equal(result[4].title,'Snapshot');
});
test('automation key takes precedence over default MANUAL and missing origin stays unknown',()=>{
  assert.equal(jobCreationOrigin('MANUAL',null),'MANUAL');
  assert.equal(jobCreationOrigin('MANUAL','DEEPL_SCAN:foo'),'AUTOMATIC');
  assert.equal(jobCreationOrigin('SHOPIFY_CHANGE',null),'AUTOMATIC');
  assert.equal(jobCreationOrigin(undefined,null),'UNKNOWN');
  assert.equal(lifecycleLabel('PUBLISH',true),'Da pubblicare');
});

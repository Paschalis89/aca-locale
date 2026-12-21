import test from 'node:test';
import assert from 'node:assert/strict';
import {canArchive,canDiscard,groupRows,matchesArchive,reviewLinks,workKey} from './workspace-lifecycle.ts';
test('archive and restore are presentation filters, not job status',()=>{
  assert.equal(matchesArchive('CURRENT',false),true);
  assert.equal(matchesArchive('CURRENT',true),false);
  assert.equal(matchesArchive('ARCHIVED',true),true);
  assert.equal(matchesArchive('ALL',true),true);
  assert.notEqual(workKey('STANDARD','same'),workKey('THEME','same'));
  for(const s of ['QUEUED','RUNNING']) assert.equal(canArchive('STANDARD',s),false);
  assert.equal(canArchive('THEME','TRANSLATING'),false);
  assert.equal(canArchive('STANDARD','COMPLETED'),true);
});
test('discard only idle unapproved unpublished proposals',()=>{
  assert.equal(canDiscard('STANDARD','COMPLETED',{status:'VALIDATED'}),true);
  assert.equal(canDiscard('STANDARD','RUNNING',{status:'VALIDATED'}),false);
  for(const status of ['APPROVED','PUBLISHED','REJECTED','GENERATING']) assert.equal(canDiscard('STANDARD','COMPLETED',{status}),false);
  for(const patch of [{approvedAt:'x'},{publishedAt:'x'},{aiReviewErrorMessage:'AI_REVIEW_IN_PROGRESS'}]) assert.equal(canDiscard('STANDARD','COMPLETED',{status:'VALIDATED',...patch}),false);
  assert.equal(canDiscard('THEME','PARTIAL_REVIEW',{itemStatus:'VALIDATION_FAILED'}),true);
  assert.equal(canDiscard('THEME','TRANSLATING',{itemStatus:'NEEDS_REVIEW'}),false);
});
test('next actions only show nonempty queues, keeping approval and publication separate',()=>{
  assert.deepEqual(reviewLinks({VALIDATED:2,NEEDS_REVIEW:1,APPROVED:3,PUBLISHED:4,REJECTED:1}),[{status:'ALL',count:3},{status:'APPROVED',count:3},{status:'PUBLISHED',count:4},{status:'REJECTED',count:1}]);
  assert.deepEqual(reviewLinks({NEEDS_REVIEW:1,FAILED:2,VALIDATION_FAILED:1,DISCARDED:3},true),[{status:'ALL',count:4},{status:'REJECTED',count:3}]);
  assert.deepEqual(reviewLinks({PENDING:4}),[]);
});
test('group by resource and locale keeps stable order and every unique row',()=>{
  const rows=[{id:1,group:'page-it'},{id:2,group:'page-en'},{id:3,group:'page-it'},{id:4,group:'article-it'}];
  assert.deepEqual(groupRows(rows,r=>r.group,true).map(r=>r.id),[1,3,2,4]);
  assert.equal(groupRows(rows,r=>r.group,false),rows);
});

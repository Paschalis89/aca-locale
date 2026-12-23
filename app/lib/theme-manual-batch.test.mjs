import test from 'node:test';
import assert from 'node:assert/strict';
import {planManualBatch,batchActive,batchErrorText} from './theme-manual-batch.ts';
const f=(key,status,extra={})=>({key,digest:'d-'+key,itemStatus:status,...extra});
test('batch plan excludes published, approved, translated, rejected, invalid but saved and uncertain fields',()=>{
  const selectedFields=[f('a','PUBLISHED'),f('b','NEEDS_REVIEW'),f('c','APPROVED'),f('d','DISCARDED'),f('e','REJECTED'),f('f','VALIDATION_FAILED'),f('g','FAILED',{manualBatchUncertain:true}),f('h','PENDING'),f('i',undefined)];
  assert.deepEqual(planManualBatch({status:'PARTIAL_REVIEW',selectedFields}),[{key:'h',digest:'d-h'},{key:'i',digest:'d-i'}]);
  assert.deepEqual(planManualBatch({status:'TRANSLATING',selectedFields}),[]);
  assert.deepEqual(planManualBatch({status:'PARTIAL_REVIEW',selectedFields:[f('a','PENDING'),f('a','FAILED')]}),[]);
});
test('durable batch active states and explicit localized failure reasons',()=>{
  assert.equal(batchActive({state:'QUEUED'}),true);
  assert.equal(batchActive({state:'RUNNING'}),true);
  assert.equal(batchActive({state:'UNCERTAIN'}),false);
  for(const code of ['DEEPL_QUOTA_EXCEEDED','DEEPL_RATE_LIMIT','DEEPL_TIMEOUT','AI_REVIEW_FAILED','VALIDATION_FAILED','WORKER_INTERRUPTED','QUOTA_UNAVAILABLE'])assert.notEqual(batchErrorText(code,true),batchErrorText('unknown',true));
});

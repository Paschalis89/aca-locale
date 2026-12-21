import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plannedJobSize } from './job-planner.ts';
test('12P never translates total scan count or previously assigned fields',()=>{
  assert.equal(plannedJobSize(0,'all',42),0);
  assert.equal(plannedJobSize(undefined,'custom',10),0);
  assert.equal(plannedJobSize(24,'all',10),24);
  assert.equal(plannedJobSize(24,'custom',10),10);
  assert.equal(plannedJobSize(7,'custom',10),0);
});
test('12P bounds all/custom lots at 500 and rejects noninteger or invalid requests',()=>{
  assert.equal(plannedJobSize(900,'all',1),500);
  assert.equal(plannedJobSize(900,'custom',501),0);
  assert.equal(plannedJobSize(900,'custom',500),500);
  for(const qty of [NaN,Infinity,-1,0,1.5]) assert.equal(plannedJobSize(30,'custom',qty),0);
});

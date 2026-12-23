import test from 'node:test';
import assert from 'node:assert/strict';
import {planThemeBatch,executeThemeBatch} from './theme-translation-batch.ts';

const f=(key,status='PENDING',digest='sha-'+key)=>({key,digest,itemStatus:status});
const draft=(fields,status='DRAFT',id='job')=>({id,status,selectedFields:fields});
const execute=(initial,options={})=>{
  const calls=[],updates=[];
  let current=initial;
  return {calls,updates,run:()=>executeThemeBatch({
    draftId:'job',plan:planThemeBatch(initial),
    read:async()=>options.fresh??initial,
    translate:async expected=>{
      calls.push(expected.key);
      if(options.throwAt===expected.key)throw new Error('DEEPL_QUOTA_EXCEEDED');
      if(options.wrongId)return {...current,id:'other'};
      current={...current,status:'PARTIAL_REVIEW',selectedFields:current.selectedFields.map(field=>
        field.key===expected.key?{...field,itemStatus:options.failAt===expected.key?'FAILED':options.validationAt===expected.key?'VALIDATION_FAILED':'NEEDS_REVIEW'}:field)};
      return current;
    },
    stopped:()=>options.stopAfter!==undefined&&calls.length>=options.stopAfter,
    onUpdate:(_,completed,total)=>updates.push([completed,total]),
  })};
};
test('plan covers all eligible fields; skips review, approved, published and discarded',()=>{
  const initial=draft([f('a'),f('b','NEEDS_REVIEW'),f('c','APPROVED'),f('d','PUBLISHED'),f('e','DISCARDED'),f('retry','FAILED'),f('validate','VALIDATION_FAILED')]);
  assert.deepEqual(planThemeBatch(initial).map(x=>x.key),['a','retry','validate']);
  assert.deepEqual(planThemeBatch({...initial,status:'TRANSLATING'}),[]);
  assert.deepEqual(planThemeBatch(draft([f('a'),f('a')])),[]);
});
test('batch completes sequentially and reports each persisted field',async()=>{
  const ex=execute(draft([f('a'),f('b'),f('c')]));
  assert.deepEqual(await ex.run(),{state:'completed',completed:3,total:3});
  assert.deepEqual(ex.calls,['a','b','c']);assert.deepEqual(ex.updates,[[1,3],[2,3],[3,3]]);
});
test('stop at first provider failure or validation failed, without automatic retry',async()=>{
  for(const options of [{failAt:'b'},{validationAt:'b'},{throwAt:'b'}]){
    const ex=execute(draft([f('a'),f('b'),f('c')]),options);
    const res=await ex.run();
    assert.equal(res.state,'failed');assert.equal(res.completed,1);assert.deepEqual(ex.calls,['a','b']);
  }
});
test('user stop preserves completed work and does not send next call',async()=>{
  const ex=execute(draft([f('a'),f('b'),f('c')]),{stopAfter:1});
  assert.deepEqual(await ex.run(),{state:'stopped',completed:1,total:3});
  assert.deepEqual(ex.calls,['a']);
});
test('changes between consent and fresh read stop before cost',async()=>{
  for(const fresh of [draft([f('a'),f('b'),f('new')]),draft([f('b'),f('a')]),draft([f('a','PENDING','changed'),f('b')]),draft([f('a','NEEDS_REVIEW'),f('b')]),draft([f('a'),f('b')],'TRANSLATING')]){
    const ex=execute(draft([f('a'),f('b')]),{fresh});
    assert.equal((await ex.run()).state,'changed');assert.equal(ex.calls.length,0);
  }
});
test('wrong response identity stops without a second paid request',async()=>{
  const ex=execute(draft([f('a'),f('b')]),{wrongId:true});
  assert.equal((await ex.run()).state,'changed');assert.deepEqual(ex.calls,['a']);
});
test('non-progress response stops and cannot loop',async()=>{
  let calls=0;
  const initial=draft([f('a'),f('b')]);
  const res=await executeThemeBatch({draftId:'job',plan:planThemeBatch(initial),read:async()=>initial,translate:async()=>{calls++;return initial},stopped:()=>false,onUpdate:()=>{}});
  assert.equal(res.state,'failed');assert.equal(calls,1);
});

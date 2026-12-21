import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceGuidedPassage,exceptionCount,changeDecision} from './guided-glossary-review.ts';
test('12R literal edits preserve source HTML and reject stale ranges',()=>{
  const text='<p>Vietri <strong>ceramics</strong> &amp; pottery</p>';
  const passage={id:'0',start:3,end:10,text:'Vietri '};
  assert.equal(replaceGuidedPassage(text,passage,'Vietri sul Mare, Italy ',true),'<p>Vietri sul Mare, Italy <strong>ceramics</strong> &amp; pottery</p>');
  assert.equal(replaceGuidedPassage(text,passage,'<b>&',true),'<p>&lt;b&gt;&amp;<strong>ceramics</strong> &amp; pottery</p>');
  assert.equal(replaceGuidedPassage(text+'x',{...passage,text:'bad'},'new',true),null);
  assert.equal(replaceGuidedPassage('Vietri', {id:'0',start:0,end:6,text:'Vietri'},'Vietri & Italy',false),'Vietri & Italy');
});
test('12R exception selections cannot exceed the deficit',()=>{
  const group={id:'g',missingCount:1,occurrences:[{id:'0'},{id:'1'}]};
  const a={groupId:'g',occurrenceId:'0',targetPassageId:'0',reason:'context'};
  const b={...a,occurrenceId:'1'};
  const decisions=changeDecision(group,[],a);
  assert.equal(exceptionCount(group,decisions),1);
  assert.deepEqual(changeDecision(group,decisions,b),decisions);
  assert.equal(exceptionCount(group,changeDecision(group,decisions,{groupId:'g',all:true,reason:'complete'})),1);
});

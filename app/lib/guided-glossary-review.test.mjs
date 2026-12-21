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

import {allGroupDecisions,guideSummary,nextOpenGroup,guidePacket,guideApprovalStatus,guidedStatusText} from './guided-glossary-review.ts';
const twoGroups={snapshot:'snapshot',passages:[],groups:[
  {id:'vietri',expectedCount:18,actualCount:5,missingCount:13,occurrences:Array.from({length:18},(_,i)=>({id:String(i)}))},
  {id:'botteghe',expectedCount:9,actualCount:7,missingCount:2,occurrences:Array.from({length:9},(_,i)=>({id:String(i)}))},
]};
test('12S two group review: 15 deficits, accepting Vietri leaves exactly 2',()=>{
  let decisions=[];
  assert.deepEqual([guideSummary(twoGroups,decisions).missing,guideSummary(twoGroups,decisions).openGroups],[15,2]);
  decisions=changeDecision(twoGroups.groups[0],decisions,{groupId:'vietri',all:true,reason:'Name in context'});
  const s=guideSummary(twoGroups,decisions);
  assert.deepEqual([s.accepted,s.remaining,s.openGroups],[13,2,1]);
  assert.equal(nextOpenGroup(twoGroups,decisions,'vietri'),'botteghe');
  const status=guideApprovalStatus({dirty:false,checkState:null,confirmed:true,errors:1,remaining:s.remaining,openGroups:s.openGroups});
  assert.equal(status.kind,'remaining');
  assert.match(guidedStatusText(status,s.remaining,true),/2 mancanze/);
  const all=allGroupDecisions(twoGroups,decisions,'Verified workshops');
  assert.equal(all.length,2);
  assert.equal(all[0].reason,'Name in context');
  assert.deepEqual([guideSummary(twoGroups,all).accepted,guideSummary(twoGroups,all).remaining],[15,0]);
  assert.equal(nextOpenGroup(twoGroups,all,'botteghe'),null);
  const packet=guidePacket(twoGroups.snapshot,all);
  assert.deepEqual(packet,{snapshot:'snapshot',decisions:all});
  assert.equal(guidePacket(twoGroups.snapshot,[]),undefined);
});
test('12S cannot approve optimistically while request pending, failed, unverified or non-glossary errors remain',()=>{
  const ready={dirty:false,checkState:null,confirmed:true,errors:0,remaining:0,openGroups:0};
  assert.equal(guideApprovalStatus(ready).kind,'ready');
  assert.equal(guideApprovalStatus({...ready,checkState:'checking'}).kind,'checking');
  assert.equal(guideApprovalStatus({...ready,checkState:'failed'}).kind,'failed');
  assert.equal(guideApprovalStatus({...ready,confirmed:false}).kind,'unverified');
  assert.equal(guideApprovalStatus({...ready,dirty:true}).kind,'unsaved');
  assert.equal(guideApprovalStatus({...ready,errors:1}).kind,'technical');
  assert.equal(guideApprovalStatus({...ready,errors:3,remaining:2,openGroups:1}).hardErrors,2);
});
test('12S blanket decision only closes incomplete groups, and undo returns the exact deficit',()=>{
  const initial=[{groupId:'vietri',occurrenceId:'0',targetPassageId:'0',reason:'Partial'}];
  const all=allGroupDecisions(twoGroups,initial,'Verified whole document');
  assert.equal(all.length,2);
  assert.ok(all.every(d=>d.all===true));
  assert.deepEqual(allGroupDecisions(twoGroups,initial,' '),initial);
  const undo=all.filter(d=>d.groupId!=='vietri');
  assert.equal(guideSummary(twoGroups,undo).remaining,13);
});

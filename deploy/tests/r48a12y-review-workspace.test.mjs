import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {reviewTextSpans,protectedEditAllowed} from '../../app/lib/review-glossary-display.ts';
import {attestDiscardedReopen} from '../../app/lib/discarded-reopen.server.ts';
const marks=[
 {id:'1',sourceTerm:'Vietri',sourceForms:['Vietri'],targetForms:['Vietri sul Mare, Italy'],caseSensitive:false,ruleType:'PREFERRED_TRANSLATION',mode:'EXACT'},
 {id:'2',sourceTerm:'ACA',sourceForms:['ACA'],targetForms:['ACA'],caseSensitive:true,ruleType:'DO_NOT_TRANSLATE',mode:'EXACT'},
 {id:'3',sourceTerm:'Vietri',sourceForms:['Vietri'],targetForms:['Vietri sul Mare sul Mare'],caseSensitive:false,ruleType:'FORBIDDEN_TRANSLATION',mode:'EXACT'},
 {id:'4',sourceTerm:'bottega',sourceForms:['bottega'],targetForms:['workshop','workshops'],caseSensitive:false,ruleType:'PREFERRED_TRANSLATION',mode:'CONTEXTUAL'},
];
test('glossary highlighting is literal and distinguishes locked, allowed, forbidden and contextual matches',()=>{
 assert.deepEqual(reviewTextSpans('Vietri sul Mare, Italy ACA %{count} Workshops Vietri sul Mare sul Mare',marks,'target').map(x=>x.kind),['allowed','protected','protected','context','forbidden']);
 assert.deepEqual(reviewTextSpans('Vietrino Vietri bottega ACA',marks,'source').map(x=>x.kind),['source','source','protected']);
});
test('manual editing preserves existing required tokens including duplicates, repairs invalid provider text',()=>{
 const source='ACA %{count} %{count} {{name}} %d';
 const old='ACA %{count} %{count} {{name}} %d';
 assert.equal(protectedEditAllowed(source,old,'New text ACA %{count} %{count} {{name}} %d',marks),true);
 for(const next of ['ACA {count} %{count} {{name}} %d','AC %{count} %{count} {{name}} %d','ACA %{count} %{count} {{nome}} %d','ACA %{count} {{name}} %d'])assert.equal(protectedEditAllowed(source,old,next,marks),false);
 assert.equal(protectedEditAllowed(source,'ACA %{wrong}',old,marks),true);
});
test('Shopify attestation is read-only, scoped, signed, and refuses changed source',async()=>{
 const saved=process.env.SHOPIFY_API_SECRET;process.env.SHOPIFY_API_SECRET='release-test-only';
 const input={kind:'STANDARD',workId:'job',field:'item',gid:'gid://shopify/Article/1',key:'body_html',digest:'digest',sourceValue:'ACA',sourceLocale:'it',targetLocale:'en',revision:'rev'};
 const source={key:input.key,digest:input.digest,value:input.sourceValue,locale:'it',type:'HTML'};
 try{
  const read=(f,targets=[])=>async(q,o)=>{assert.match(q,/query AcaStoreReopenSource/);assert.doesNotMatch(q,/mutation/);assert.equal(o.variables.id,input.gid);return {json:async()=>({data:{translatableResource:{resourceId:input.gid,translatableContent:[f],translations:targets}}})}};
  const result=await attestDiscardedReopen(read(source),'shop',input);
  assert.equal(result.proof.targetDigest,null);
  assert.equal(result.headers['X-ACA-Reopen-Signature'],createHmac('sha256','release-test-only').update('reopen-discarded\n'+result.headers['X-ACA-Reopen-Timestamp']+'\nshop\n'+JSON.stringify(result.proof)).digest('hex'));
  assert.equal(await attestDiscardedReopen(read({...source,digest:'changed'}),'shop',input),null);
  const target={key:input.key,locale:'en',value:'text',outdated:false,market:null};
  assert.equal(await attestDiscardedReopen(read(source,[target,target]),'shop',input),null);
 }finally{if(saved===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=saved;}
});
test('review opens a full width screen; notes and AI are independent of approval and publication',()=>{
 const ui=readFileSync('app/routes/app._index.tsx','utf8');
 assert.match(ui,/aca-ry-list" hidden=\{reviewDetailOpen\}/);
 assert.match(ui,/aca-ry-detail" hidden=\{!reviewDetailOpen\}/);
 assert.match(ui,/protectedEditAllowed\(reviewSource,editor.value,value,activeMarks\)/);
 assert.match(ui,/items\/\$\{item.id\}\/ai-review/);
 assert.match(ui,/note:editor.note.trim\(\)\|\|undefined/);
 const work=readFileSync('backend/src/translation-jobs/workspace-lifecycle.service.ts','utf8');
 assert.match(work,/verifyDiscardedReopenProof/);
 assert.match(work,/regeneratedFromItemId:item.id/);
 assert.match(work,/if \(competing\) throw/);
 const theme=readFileSync('backend/src/translation-jobs/theme-draft-translation.service.ts','utf8');
 assert.match(theme,/item.discardHistory=\[\.\.\.history/);
 assert.match(theme,/item.reviewRevision = randomUUID\(\)/);
 assert.match(theme,/item.reviewNote=note.trim\(\)/);
});

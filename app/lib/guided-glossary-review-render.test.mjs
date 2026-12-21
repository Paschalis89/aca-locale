import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {guideApprovalStatus,guideSummary,allGroupDecisions} from './guided-glossary-review.ts';

const source=readFileSync(new URL('./guided-glossary-review-panel.tsx',import.meta.url),'utf8');
let js=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
for(const name of ['react','react/jsx-runtime'])js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(import.meta.resolve(name)));
js=js.replace('from "./guided-glossary-review"','from '+JSON.stringify(new URL('./guided-glossary-review.ts',import.meta.url).href));
const {GuidedGlossaryReviewPanel}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const group=(id,source,target,expectedCount,actualCount)=>({id,terms:[target],expectedCount,actualCount,missingCount:expectedCount-actualCount,matchingPassageIds:[],occurrences:Array.from({length:expectedCount},(_,i)=>({id:String(i),sourceTerm:source,before:'',match:source,after:'',suggestedPassageId:null,relatedPassageIds:[]}))});
const plan={snapshot:'example',passages:[{id:'0',start:0,end:6,text:'Vietri'}],groups:[group('v','Vietri','Vietri sul Mare, Italy',18,5),group('b','Botteghe','Workshop',9,7)]};
const render=(decisions,phase=null,hard=0)=>{
  const s=guideSummary(plan,decisions),status=guideApprovalStatus({dirty:false,checkState:phase,confirmed:phase===null,errors:s.openGroups+hard,remaining:s.remaining,openGroups:s.openGroups});
  return renderToStaticMarkup(createElement(GuidedGlossaryReviewPanel,{plan,value:'Vietri',html:false,it:true,busy:phase==='checking',decisions,status,onDraftDirty:()=>{},onDecisions:()=>{},onEdit:()=>{},onLocate:()=>{},onCheck:()=>{},onReset:()=>{}}));
};
test('12S real rendered overview presents one action per group and not unrelated passage indices',()=>{
  const html=render([]);
  assert.match(html,/Vietri sul Mare, Italy/);
  assert.match(html,/Botteghe/);
  assert.match(html,/Accetta tutte le 13 mancanze/);
  assert.match(html,/Accetta tutte le 2 mancanze/);
  assert.match(html,/15 mancanze terminologiche ancora da gestire/);
  assert.match(html,/Accetta tutte le eccezioni terminologiche/);
  assert.doesNotMatch(html,/1\/27|7\/41/);
});
test('12S real rendered approval status is never ready before backend confirmation',()=>{
  const decisions=allGroupDecisions(plan,[],'Reviewed');
  const pending=render(decisions,'checking');
  assert.match(pending,/Verifica automatica in corso/);
  assert.doesNotMatch(pending,/Traduzione pronta per l.approvazione/);
  const failed=render(decisions,'failed');
  assert.match(failed,/Riprova controllo/);
  assert.match(failed,/Ricarica regole e azzera eccezioni/);
  const blocked=render(decisions,null,1);
  assert.match(blocked,/error[ei] non derogabil[ei]/);
  assert.doesNotMatch(blocked,/Traduzione pronta per l.approvazione/);
  assert.match(render(decisions),/Traduzione pronta per l.approvazione/);
});

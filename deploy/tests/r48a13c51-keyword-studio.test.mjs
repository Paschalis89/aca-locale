import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';

const read = p => readFileSync(p,'utf8');
const data = js => 'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
const compile = (path,imports={}) => {
  let js=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  js=js.replace(/^import ["']\.\/(?:scan-loading|keyword-studio)\.css["'];\s*$/gm,'');
  for(const [name,url] of Object.entries({'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),...imports}))js=js.replaceAll('"'+name+'"',JSON.stringify(url)).replaceAll("'"+name+"'",JSON.stringify(url));
  return data(js);
};
const {KeywordStudio,keywordFailureMessage}=await import(compile('app/lib/keyword-studio.tsx',{'./scan-loading':compile('app/lib/scan-loading.tsx')}));
const source={term:'ceramica',occurrences:49,fields:34};
const protectedTerm={term:'amalfi coast artistry',occurrences:40,fields:40};
const report={sourceLocale:'it',storeFields:440,totalStoreFields:440,themeFields:61,themeDrafts:12,observedAt:'2026-12-23T12:00:00Z',candidates:[source,protectedTerm],recommendations:[{...source,reason:'Categoria principale'}],provider:'ANTHROPIC',model:'test-model',estimatedCostUsd:0.017258};
const noop=()=>{};
const render=(extra={})=>renderToStaticMarkup(createElement(KeywordStudio,{it:true,report,pending:null,disabled:false,error:null,search:'',page:1,recommendationsOnly:false,glossaryTerms:['Amalfi Coast Artistry'],onAnalyze:noop,onSuggest:noop,onSearch:noop,onFilter:noop,onPage:noop,onCreate:noop,formatDate:()=> '23/12/2026, 12:00',formatCost:value=>String(value)+' USD',...extra}));

test('13C.5.1 keyword overview separates actions, scope notice, four metrics and actual cost',()=>{
  const html=render();
  assert.match(html,/aca-keyword-overview[\s\S]*aca-keyword-heading[\s\S]*aca-keyword-actions[\s\S]*aca-keyword-notice[\s\S]*aca-keyword-metrics[\s\S]*aca-keyword-ai-meta[\s\S]*aca-keyword-results/);
  assert.equal((html.match(/class="aca-keyword-stat"/g)||[]).length,4);
  assert.match(html,/440 campi disponibili/);
  assert.match(html,/Limiti del campione/);
  assert.match(html,/0\.017258 USD/);
  assert.match(html,/non il volume di ricerca Google/);
  assert.doesNotMatch(html,/aca-scan-loading/);
  const css=read('app/lib/keyword-studio.css');
  assert.match(css,/\.aca-keyword-overview,\.aca-keyword-results\{display:grid;gap:16px/);
  assert.match(css,/\.aca-keyword-table\{[^}]*table-layout:fixed/);
  assert.match(css,/\.aca-keyword-table-wrap\{[^}]*overflow:auto/);
  assert.match(css,/max-width:650px/);
});

test('13C.5.1 shared indeterminate loader distinguishes paid AI and local and prevents duplicate mutations',()=>{
  const ai=render({pending:'ai'});
  assert.match(ai,/role="status"[^>]* aria-live="polite"/);
  assert.match(ai,/Ricerca suggerimenti IA in corso/);
  assert.match(ai,/Risultati precedenti/);
  assert.match(ai,/disabled=""[^>]*>Analisi IA in corso/);
  assert.match(ai,/disabled=""[^>]*>Analizza contenuti locali/);
  assert.match(ai,/disabled=""[^>]*>Crea regola/);
  assert.doesNotMatch(ai,/aria-valuenow/);
  const local=render({pending:'local',report:null});
  assert.match(local,/Analisi dei contenuti locali in corso/);
  assert.doesNotMatch(local,/Nessuna analisi effettuata/);
  const ui=read('app/routes/app._index.tsx').split('const loadKeywordReport=')[1].split('const draftKeyword=')[0];
  assert.match(ui,/if\(keywordRequest.current\|\|busyAction/);
  assert.ok(ui.indexOf('askProjectConfirmation')<ui.indexOf('setKeywordPending(withAi?'));
  assert.ok(ui.indexOf('setKeywordPending(withAi?')<ui.indexOf('apiCall("/api/backend/glossary/keywords"'));
  assert.match(ui,/confirmProviderUsage:true/);
  assert.match(ui,/finally\{\s*keywordRequest.current=false;\s*setKeywordPending\(null\)/);
  assert.doesNotMatch(ui,/setKeywordReport\(null\)/);
});

test('13C.5.1 table uses aligned columns, real counts, normalized glossary identity and AI reason in all results',()=>{
  const html=render();
  assert.match(html,/<table class="aca-keyword-table"/);
  assert.equal((html.match(/scope="col"/g)||[]).length,4);
  assert.match(html,/Consigliata IA/);
  assert.match(html,/Categoria principale/);
  assert.match(html,/class="aca-keyword-number">49/);
  assert.match(html,/class="aca-keyword-number">34/);
  assert.match(html,/Nel glossario/);
  assert.equal((html.match(/>Crea regola</g)||[]).length,1);
  assert.match(render({recommendationsOnly:true}),/aria-pressed="true">Consigliate dall’IA/);
  assert.doesNotMatch(render({recommendationsOnly:true}),/amalfi coast artistry/);
  assert.match(render({search:'NO-MATCH'}),/Nessuna keyword in questi risultati/);
  assert.match(render({glossaryTerms:null}),/disabled=""[^>]*>Crea regola/);
});

test('13C.5.1 pagination clamps to results, failed AI report is not shown as successful, and error preserves prior report',()=>{
  const many=Array.from({length:25},(_,i)=>({term:`term ${i+1}`,occurrences:2,fields:1}));
  const html=render({report:{...report,candidates:many,recommendations:undefined},page:100});
  assert.match(html,/25–25 di 25 risultati/);
  assert.match(html,/3 \/ 3/);
  assert.equal((html.match(/class="aca-13c5-keyword-row"/g)||[]).length,1);
  assert.match(render({report:{...report,estimatedCostUsd:null,validResponse:false,usageRecorded:false}}),/Risposta IA non valida/);
  assert.match(render({report:{...report,estimatedCostUsd:null}}),/Non reperibile/);
  assert.match(render({report:{...report,usageRecorded:false}}),/Consumo non confermato/);
  const error=keywordFailureMessage(new Error('KEYWORD_AI_RATE_LIMIT'),true);
  assert.match(error,/una richiesta IA al minuto e dieci in 24 ore/);
  assert.match(render({error}),/role="alert"[\s\S]*Frequenza massima raggiunta[\s\S]*I risultati precedenti restano disponibili/);
  assert.match(keywordFailureMessage(new Error('Keyword AI request failed; no automatic retry.'),false),/No automatic retry/);
  assert.doesNotMatch(keywordFailureMessage(new Error('secret api key'),true),/secret api key/);
  assert.match(render({it:false}),/Keyword research/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';

const read=p=>readFileSync(p,'utf8');
function moduleUrl(path,deps={}){
  let js=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  js=js.replace(/^import ["']\.\/scan-loading\.css["'];\s*$/m,'');
  for(const name of ['react','react/jsx-runtime'])js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(import.meta.resolve(name)));
  for(const [name,url] of Object.entries(deps))js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(url));
  return 'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
}
const {FieldComparison}=await import(moduleUrl('app/lib/field-inspector.tsx',{
  './review-studio':moduleUrl('app/lib/review-studio.ts'),
  './resource-destinations':moduleUrl('app/lib/resource-destinations.ts'),
  './scan-loading':moduleUrl('app/lib/scan-loading.tsx')
}));
const data={source:'it',locale:'en',sourceValue:'I Costaioli: chi erano i pittori della Costiera Amalfitana',translatedValue:'The Costaioli: Who Were the Painters of the Amalfi Coast?',sourceTruncated:false,translatedTruncated:false,status:'TRANSLATED',scannedAt:'2026-12-22T00:47:09.000Z'};
const render=(extra={},it=true)=>renderToStaticMarkup(createElement(FieldComparison,{data:{...data,...extra},it}));

test('12V.4 text-only title has paired distinct language cards and no redundant code action',()=>{
  const html=render();
  assert.match(html,/aca-sc-compare-original/);
  assert.match(html,/aca-sc-compare-translated/);
  assert.match(html,/🇮🇹/);
  assert.match(html,/🇬🇧/);
  assert.match(html,/Inglese \(EN\)/);
  assert.match(html,/lang="it"/);
  assert.match(html,/lang="en"/);
  assert.match(html,/Ultima rilevazione Shopify/);
  assert.match(html,/in sola lettura/);
  assert.doesNotMatch(html,/<button|<pre/);
});
test('12V.4 supported HTML gets a selected safe preview and explicit code mode',()=>{
  const html=render({sourceValue:'<h2>Titolo</h2><p><strong>Testo</strong><a href="https://example.test/secret">Link</a><img src="https://example.test/track"></p>',translatedValue:'<p>Text</p>'});
  assert.match(html,/aria-pressed="true"[^>]*>Anteprima/);
  assert.match(html,/aria-pressed="false"[^>]*>Codice/);
  assert.match(html,/<h2>Titolo<\/h2>/);
  assert.match(html,/<strong>Testo<\/strong>/);
  assert.match(html,/\[Immagine non caricata\]/);
  assert.doesNotMatch(html,/<a |<img |https:\/\/example\.test/);
});
test('12V.4 unsupported or truncated HTML is escaped and fallback remains explicit',()=>{
  const html=render({sourceValue:'<script>alert(1)</script>',translatedValue:'<p>truncated',translatedTruncated:true});
  assert.match(html,/HTML non supportato/);
  assert.match(html,/HTML troncato/);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script>|<button/);
  assert.match(html,/<pre>&lt;p&gt;truncated…<\/pre>/);
});
test('12V.4 plain truncated text remains in reading view and missing translations are not represented as complete',()=>{
  const html=render({sourceValue:'Text',sourceTruncated:true,translatedValue:null,status:'MISSING'});
  assert.match(html,/Text…/);
  assert.match(html,/Nessuna traduzione rilevata/);
  assert.doesNotMatch(html,/<pre|<button/);
  assert.match(render({status:'OUTDATED'}),/La traduzione rilevata è da aggiornare/);
});
test('12V.4 labels are locale-specific, including English variant and unknown locale fallback',()=>{
  assert.match(render({locale:'fr'}),/🇫🇷.*Francese \(FR\)/);
  assert.match(render({locale:'en-US'},false),/🇺🇸.*English[^<]*\(EN-US\)/);
  assert.match(render({locale:'xx-ZZ'}),/🌐/);
});
test('12V.4 white original and pale green target have separate borders and responsive layout',()=>{
  const css=read('app/lib/store-content-studio.css');
  assert.match(css,/\.aca-sc-compare-grid>div\{[^}]*border:1px solid #DDD8CC[^}]*background:#fff/);
  assert.match(css,/\.aca-sc-compare-grid>\.aca-sc-compare-translated\{background:#f0f8f4;border-color:#cfe0d8/);
  assert.match(css,/\.aca-sc-compare-mode>\.aca-btn\[aria-pressed="true"\]/);
  assert.match(css,/\.aca-sc-field-detail,\.aca-sc-compare-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
});

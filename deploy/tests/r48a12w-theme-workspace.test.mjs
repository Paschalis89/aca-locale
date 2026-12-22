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
const domain=await import(moduleUrl('app/lib/theme-workspace-domain.ts'));
const {themeCoverage,themeTextTotal,themeFieldPresentation,themeFieldGroup,groupThemeFields,filterThemeFields,themeSelection,eligibleThemeField,themePlaceholderNames}=domain;
const field=(key,extra={})=>({key,type:'SINGLE_LINE_TEXT_FIELD',sourceLocale:'it',digest:'abc',status:'MISSING',reason:null,sourcePreview:'Testo da tradurre',translatedPreview:null,sourceTruncated:false,translatedTruncated:false,assigned:false,blocked:false,...extra});
const shipping=field('checkout.shipping.split_shipping_arrives_in.many',{sourcePreview:'Arriva in %{count} spedizioni'});
const subscription=field('checkout.subscription.following_cycles_by.week.many',{sourcePreview:', poi %{total_price} ogni %{count} settimane'});
const translated=field('cart.title',{status:'TRANSLATED',sourcePreview:'Carrello',translatedPreview:'Cart'});
const assigned=field('products.product.title',{assigned:true,proposalStatus:'NEEDS_REVIEW'});
const excluded=field('theme.url',{status:'EXCLUDED',reason:'URI',sourcePreview:'https://example.test'});
const blocked=field('navigation.button',{blocked:true});
test('12W coverage counts only eligible text denominator, not technical exclusions or work-state counters',()=>{
  const counts={fields:4350,translated:4316,missing:25,outdated:1,excluded:8,assigned:5,available:20,blocked:1};
  assert.equal(themeTextTotal(counts),4342);
  assert.equal(themeCoverage(counts),99.4);
  assert.equal(themeCoverage({...counts,translated:0,missing:0,outdated:0}),null);
});
test('12W friendly titles for shipping and recurring text preserve exact keys and distinct grammatical variants',()=>{
  assert.equal(themeFieldPresentation(shipping,true).title,'Arrivo in più spedizioni');
  assert.equal(themeFieldPresentation(subscription,true).title,'Abbonamento settimanale');
  assert.equal(themeFieldPresentation(shipping,false).title,'Arrival in multiple shipments');
  const other=field(shipping.key.replace(/many$/,'other'),{sourcePreview:shipping.sourcePreview});
  assert.equal(themeFieldPresentation(shipping,true).variant,'many');
  assert.equal(themeFieldPresentation(other,true).variant,'other');
  assert.deepEqual(themeSelection([], [shipping,other], [shipping.key,other.key],true),[shipping.key,other.key]);
});
test('12W unfamiliar keys use readable source instead of fabricated labels; grouping is display only',()=>{
  const unknown=field('section.custom.n42',{sourcePreview:'Opera originale, dipinta a mano'});
  assert.equal(themeFieldPresentation(unknown,true).title,'Opera originale, dipinta a mano');
  assert.equal(themeFieldGroup(unknown),'other');
  assert.equal(themeFieldGroup(excluded),'technical');
  assert.equal(themeFieldGroup(subscription),'subscriptions');
  assert.equal(themeFieldGroup(shipping),'shipping');
  assert.deepEqual(groupThemeFields([excluded,unknown,translated,subscription,shipping]).map(([id])=>id),['shipping','subscriptions','cart','other','technical']);
});
test('12W status, group and text filters work independently, technical/assigned/blocked never eligible',()=>{
  const fields=[shipping,subscription,translated,assigned,excluded,blocked];
  assert.deepEqual(filterThemeFields(fields,'AVAILABLE','ALL','',true),[shipping,subscription]);
  assert.deepEqual(filterThemeFields(fields,'ALL','shipping','spedizioni',true),[shipping]);
  assert.deepEqual(filterThemeFields(fields,'ALL','ALL','cart',true),[translated]);
  assert.deepEqual(filterThemeFields(fields,'ASSIGNED','ALL','',true),[assigned]);
  assert.deepEqual(filterThemeFields(fields,'EXCLUDED','ALL','',true),[excluded]);
  assert.deepEqual(filterThemeFields(fields,'BLOCKED','ALL','',true),[blocked]);
  assert.equal(eligibleThemeField(field('stale',{status:'OUTDATED'})),true);
  for(const f of [translated,assigned,excluded,blocked])assert.equal(eligibleThemeField(f),false);
});
test('12W selection persists between filtered pages, excludes unavailable keys, deduplicates and never exceeds 50',()=>{
  const many=Array.from({length:62},(_,i)=>field('custom.'+i));
  const fields=[...many,assigned,excluded,blocked,translated];
  let selected=themeSelection([] ,fields,many.slice(0,30).map(f=>f.key),true);
  selected=themeSelection(selected,fields,[many[0].key,...many.slice(30).map(f=>f.key),assigned.key,excluded.key,blocked.key,translated.key],true);
  assert.equal(selected.length,50);assert.equal(new Set(selected).size,50);assert.equal(selected[0],many[0].key);
  assert.ok(!selected.includes(assigned.key));assert.ok(!selected.includes(excluded.key));assert.ok(!selected.includes(blocked.key));
  selected=themeSelection(selected,fields,[many[0].key],false);
  assert.equal(selected.length,49);assert.ok(!selected.includes(many[0].key));
  assert.deepEqual(themeSelection([assigned.key],fields,['no-match'],true),[]);
});
test('12W variable list is deduplicated and never modifies text',()=>{
  assert.deepEqual(themePlaceholderNames(subscription.sourcePreview),['%{total_price}','%{count}']);
  assert.deepEqual(themePlaceholderNames('%{count} %{count}'),['%{count}']);
  assert.deepEqual(themePlaceholderNames('normal text'),[]);
});
const {FieldComparison}=await import(moduleUrl('app/lib/field-inspector.tsx',{
  './review-studio':moduleUrl('app/lib/review-studio.ts'),
  './resource-destinations':moduleUrl('app/lib/resource-destinations.ts'),
  './scan-loading':moduleUrl('app/lib/scan-loading.tsx')
}));
test('12W theme comparison uses common white/green cards, truthful preview bound, safe escaped HTML',()=>{
  const props={it:true,context:'theme',data:{source:'it',locale:'en',sourceValue:shipping.sourcePreview,translatedValue:null,sourceTruncated:false,translatedTruncated:false,status:'MISSING',scannedAt:'2026-12-22T00:00:00Z'}};
  const html=renderToStaticMarkup(createElement(FieldComparison,props));
  assert.match(html,/aca-sc-compare-original/);assert.match(html,/aca-sc-compare-translated/);
  assert.match(html,/Lettura Shopify/);assert.match(html,/max 800 caratteri per lato/);
  assert.match(html,/Nessuna traduzione rilevata/);assert.match(html,/%\{count\}/);
  assert.doesNotMatch(html,/4\.000|<button/);
  const hostile=renderToStaticMarkup(createElement(FieldComparison,{...props,data:{...props.data,sourceValue:'<script>alert(1)</script>'}}));
  assert.doesNotMatch(hostile,/<script>/);assert.match(hostile,/&lt;script&gt;/);
});
test('12W route uses exact field navigation and keeps canonical draft POST separate from paid work',()=>{
  const ui=read('app/lib/theme-studio.tsx'),index=read('app/routes/app._index.tsx'),css=read('app/lib/theme-studio.css');
  assert.match(ui,/onOpenDraft\(draft.id,f.key\)/);
  assert.match(ui,/themeSelection\(\[\],fields,picked,true\)/);
  assert.match(ui,/method:"POST",body:JSON.stringify\(\{resourceId:row.resourceId,themeId:themeId.split\("\/"\).pop\(\),locale,keys\}\)/);
  assert.doesNotMatch(ui,/intent:"translate-next"|intent:"publish-approved"/);
  assert.match(ui,/created.resourceGid!==row.resourceId/);
  assert.match(ui,/created.targetLocale!==locale/);
  assert.match(ui,/data.category!==row.category/);
  assert.match(ui,/signal:controller.signal/);
  assert.match(index,/setThemeJobFocus\(key===undefined\?null:\{draftId:id,key\}\)/);
  assert.match(index,/setJobOriginFilter\("THEME"\);setJobsPage\(1\)/);
  assert.match(index,/new URLSearchParams\(\{id:requested\}\)/);
  assert.match(index,/exact.id!==requested/);
  assert.match(index,/requestId!==themeDraftRequest.current/);
  assert.match(index,/selectedThemeJob.selectedFields.filter\(field=>themeJobFocus\?\.draftId!==selectedThemeJob.id\|\|themeJobFocus.key===field.key\)/);
  assert.match(index,/Mostra tutti i campi/);
  assert.match(css,/\.aca-ts-resource-row\{/);assert.match(css,/\.aca-ts-field-group\{/);
});
test('12W authenticated exact draft loader validates identifiers and never changes draft action paths',async()=>{
  // Exercise the real read loader with an isolated fake Shopify authenticator and fetch.
  const source=read('app/routes/api.shopify.theme-drafts.ts');
  const loader=source.slice(source.indexOf('export async function loader'));
  const mock='const authenticate={admin:async(req)=>{globalThis.__themeWAuth.push(req.url)}};const backendUrl=()=>"https://backend.invalid";';
  const js=ts.transpileModule(mock+loader,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const {loader:load}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const old=globalThis.fetch;const calls=[];globalThis.__themeWAuth=[];
  globalThis.fetch=async (url,options)=>{calls.push({url,options});return Response.json({id:'c1234567890123456789',selectedFields:[]});};
  try{
    const req=(query,auth=true)=>({request:new Request('https://app.invalid/api/shopify/theme-drafts'+query,{headers:auth?{authorization:'Bearer test-token'}:{}})});
    assert.equal((await load(req('?id=../../index'))).status,400);
    assert.equal((await load(req('',false))).status,401);
    assert.equal(calls.length,0);
    const id='c1234567890123456789';
    const result=await load(req('?id='+id));assert.equal(result.status,200);assert.equal(result.headers.get('Cache-Control'),'no-store');
    assert.equal(calls[0].url,'https://backend.invalid/api/v1/translations/theme-drafts/'+id);
    assert.equal(calls[0].options.headers.Authorization,'Bearer test-token');assert.equal(calls[0].options.method,undefined);
    await load(req(''));assert.equal(calls[1].url,'https://backend.invalid/api/v1/translations/theme-drafts');
    assert.equal(globalThis.__themeWAuth.length,4);
  }finally{globalThis.fetch=old;delete globalThis.__themeWAuth;}
});

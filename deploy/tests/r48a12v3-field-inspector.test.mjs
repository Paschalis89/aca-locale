import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
const read=p=>readFileSync(p,'utf8');
const data=js=>'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
function moduleUrl(path,imports={}){
  let js=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,experimentalDecorators:true}}).outputText;
  js=js.replace(/^import ["']\.\/scan-loading\.css["'];\s*$/m,'');
  for(const [name,url] of Object.entries(imports))js=js.replaceAll('"'+name+'"',JSON.stringify(url)).replaceAll("'"+name+"'",JSON.stringify(url));
  return data(js);
}
// The actual service, with framework imports stubbed, works on a read-only Prisma test double.
const root='backend/src/translation-jobs/';
const {TranslationJobsService}=await import(moduleUrl(root+'translation-jobs.service.ts',{
  '@nestjs/common':data('export const Injectable=()=>x=>x;export class BadRequestException extends Error{};export class NotFoundException extends Error{}'),
  '../database/prisma.service.js':data('export class PrismaService{}'),
  './metaobject-job-fields.js':moduleUrl(root+'metaobject-job-fields.ts',{'../translation-validation/shopify-rich-text.js':moduleUrl('backend/src/translation-validation/shopify-rich-text.ts')}),
  './scan-job-planner.js':moduleUrl(root+'scan-job-planner.ts'),
  '../translation-scanner/seo-resource-scope.js':moduleUrl('backend/src/translation-scanner/seo-resource-scope.ts'),
  './store-content-scope.js':moduleUrl(root+'store-content-scope.ts'),
  '../translation-coordination/translation-scope-lock.js':data('export const lockTranslationScope=()=>{throw Error("write invoked")}; export const BLOCKING_TRANSLATION_ITEM_STATUSES=[];')
}));
const scope={locale:'en',type:'ARTICLE',resource:'gid://shopify/Article/123',fieldId:'field123'};
const state={status:'TRANSLATED',translatedValue:'Hello',scannedAt:new Date(),field:{id:'field123',key:'body_html',type:'TEXT',sourceValue:'Ciao',sourceDigest:'current'}};
function setup(value=state){
  const queries=[];let transactions=0;
  const service=new TranslationJobsService({shop:{findUnique:async({where})=>{assert.equal(where.shopifyDomain,'shop');return {id:'tenant',sourceLocale:'it',languages:[{language:{locale:'en'}}]}}},$transaction:async fn=>{transactions++;return fn({translationState:{findFirst:async q=>{queries.push(q);return value}},translationJobItem:{findMany:async q=>{queries.push(q);return [{id:q.where.sourceDigest==='current'?'new':'old',jobId:'job',status:'PUBLISHED',updatedAt:new Date()}]}}})}});
  return {service,queries,transactions:()=>transactions};
}
test('12V.3 field detail reads only exact tenant, language, resource and bounded history',async()=>{
  const {service,queries}=setup();const result=await service.inspectField('shop',scope);
  assert.deepEqual(queries[0].where,{targetLocale:'en',field:{sourceLocale:'it',deletedAt:null,resource:{shopId:'tenant',deletedAt:null,resourceType:{in:['ARTICLE']},shopifyResourceId:{in:[scope.resource]}},id:'field123'}});
  for(const q of queries.slice(1)){assert.equal(q.take,5);assert.deepEqual(q.where.job,{shopId:'tenant',sourceLocale:'it',targetLocale:'en'});assert.equal(q.where.fieldId,'field123');}
  assert.equal(queries[1].where.sourceDigest,'current');assert.deepEqual(queries[2].where.sourceDigest,{not:'current'});
  assert.equal(result.translatedValue,'Hello');assert.deepEqual(result.jobs.map(j=>[j.id,j.currentSnapshot]),[['new',true],['old',false]]);
});
test('12V.3 read-only inspector rejects invalid, primary, foreign resource and technical scopes',async()=>{
  for(const extra of [{locale:'it'},{locale:'de'},{resource:'gid://shopify/Product/123'},{product:'gid://shopify/Product/123'},{fieldId:''},{type:'METAOBJECT'}]){
    const {service,transactions}=setup();await assert.rejects(service.inspectField('shop',{...scope,...extra}));assert.equal(transactions(),0);
  }
  for(const value of [null,{...state,field:{...state.field,type:'URI'}},{...state,status:'EMPTY_SOURCE'}]){
    const {service,queries}=setup(value);await assert.rejects(service.inspectField('shop',scope));assert.equal(queries.length,1);
  }
});
test('12V.3 comparison is bounded, read-only and distinguishes missing or stale recorded translation',async()=>{
  const {service}=setup({...state,status:'OUTDATED',translatedValue:'x'.repeat(5000),field:{...state.field,sourceValue:'a'.repeat(5000)}});
  const result=await service.inspectField('shop',scope);
  assert.equal(result.status,'OUTDATED');assert.equal(result.sourceValue.length,4000);assert.equal(result.translatedValue.length,4000);assert.ok(result.sourceTruncated&&result.translatedTruncated);
  const missing=await setup({...state,translatedValue:null,status:'MISSING'}).service.inspectField('shop',scope);
  assert.equal(missing.translatedValue,null);assert.equal(missing.translatedTruncated,false);
});
test('12V.3 manual METAOBJECT admission stops before transaction without deleting history',async()=>{
  const {service,transactions}=setup();await assert.rejects(service.create('shop',{targetLocale:'en',resourceTypes:['METAOBJECT'],maxItems:1}),/Metaobject manual jobs require one exact selected resource/);assert.equal(transactions(),0);
  const ui=read('app/routes/app._index.tsx');assert.match(ui,/standardResourceTypes=resourceTypes.filter\(type=>type!=="METAOBJECT"\)/);assert.match(ui,/scopedMetaobject\?\["METAOBJECT"\]:\[\]/);assert.match(ui,/\.\.\.reviewTypes,\.\.\.resourceTypes/);
  const scan=read('app/routes/api.shopify.translatable-resources.ts').split('export async function action(')[1];
  assert.match(scan,/resourceType === "METAOBJECT" \|\| !isShopifyTranslatableResourceType/);
});
test('12V.3 open exact job from comparison including archived work; no automatic create',()=>{
  const ui=read('app/routes/app._index.tsx'),inspector=read('app/lib/field-inspector.tsx');
  assert.match(inspector,/onClick=\{\(\)=>openJob\(job\)\}/);
  const open=ui.split('const openInspectorJob=')[1].split('const openThemeReview')[0];
  assert.match(open,/setArchiveFilter\("ALL"\)/);assert.match(open,/setJobSearch\(claim.jobId\)/);assert.match(open,/setActiveTab\("jobs"\)/);assert.match(open,/item.id===claim.id/);assert.doesNotMatch(open,/createJob|method:"POST"|openStandardReview/);
  assert.match(ui,/item.id===inspectorJobFocus.itemId/);
  assert.match(inspector,/signal:controller.signal/);assert.match(inspector,/parseReviewPreview/);assert.doesNotMatch(inspector,/dangerouslySetInnerHTML/);
});
test('12V.3 bounded theme cache is keyed by exact theme and language; loading is local and indeterminate',async()=>{
  const studio=read('app/lib/theme-studio.tsx'),ui=read('app/routes/app._index.tsx');
  assert.match(studio,/initial=\{cache.current.get\(theme.id\+"\|"\+locale\)\}/);
  assert.match(studio,/cache.current.size>6/);assert.match(studio,/if\(report&&!busy\)rememberRef.current/);assert.match(studio,/setBusy\(true\);setError\(""\)/);assert.match(studio,/Scansione non riuscita. L’ultima rilevazione resta disponibile/);assert.match(studio,/scan-snapshot\?kind=THEME/);assert.doesNotMatch(studio,/localStorage|sessionStorage/);
  assert.match(ui,/<div id="aca-theme-tool-translations"[^>]+hidden=\{activeTab!=="scanner"\|\|scannerMode!=="THEME"\}/);
  const {ScanLoading}=await import(moduleUrl('app/lib/scan-loading.tsx',{'react/jsx-runtime':import.meta.resolve('react/jsx-runtime')}));
  const html=renderToStaticMarkup(createElement(ScanLoading,{it:true,title:'Scansione in corso'}));
  assert.match(html,/role="status"/);assert.match(html,/Scansione in corso/);assert.doesNotMatch(html,/aria-valuenow|%/);
  assert.match(read('app/lib/scan-loading.css'),/prefers-reduced-motion/);
});

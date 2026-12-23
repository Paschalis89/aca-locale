import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { WORKSPACE_GROUPS, currentWorkspacePage, matchesJobStatus } from '../../app/lib/workspace-navigation-domain.ts';
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const moduleUrl=(path,imports={})=>{
 let out=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of Object.entries(imports))out=out.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return 'data:text/javascript;base64,'+Buffer.from(out).toString('base64');
};
const idsUrl=new URL('../../app/lib/theme-resource-identity.ts',import.meta.url).href;
const domainUrl=moduleUrl('app/lib/theme-studio-domain.ts',{'./theme-resource-identity':idsUrl});
const {scanThemeCatalogPage,readThemeStudioDetail,readThemeParentFieldCount}=await import(moduleUrl('app/lib/theme-catalog.server.ts',{'./theme-resource-identity':idsUrl,'./theme-studio-domain':domainUrl,'./theme-coverage-evidence':moduleUrl('app/lib/theme-coverage-evidence.ts')}));
const theme='191569199431', other='191569199432', themeId='gid://shopify/OnlineStoreTheme/'+theme;
const category='ONLINE_STORE_THEME_JSON_TEMPLATE';
const gid=(name,id=theme)=>'gid://shopify/OnlineStoreThemeJsonTemplate/'+name+'?theme_id='+id;
const own=gid('blog'), own2=gid('collection.collection_ceramic'), foreign=gid('index',other);
const field=(key,value='Testo di prova',type='SINGLE_LINE_TEXT_FIELD')=>({key,value,type,locale:'it',digest:'abc'});
const resource=(id,fields=[field('title')],translations=[])=>({resourceId:id,translatableContent:fields,translations});
const connection=(nodes,more=false,endCursor=null)=>({nodes,pageInfo:{hasNextPage:more,endCursor}});
const args={themeId,numericId:theme,locale:'en',category,after:null,drafts:new Map()};
function fake(handler){
 const calls=[];
 return {calls,graphql:async(document,{variables})=>{
   calls.push({document,variables});
   return {json:async()=>handler(document,variables)};
 }};
}

test('12U regression: empty nested connection is irrelevant; category catalog includes selected theme from mixed-theme pages',async()=>{
 const mock=fake((doc,v)=>{
  if(doc.includes('AcaThemeStudioCatalog')){
   assert.equal(v.resourceType,category);
   if(v.after===null)return {data:{theme:{id:themeId},translatableResources:connection([{resourceId:foreign},{resourceId:own}],true,'p2')}};
   assert.equal(v.after,'p2');
   return {data:{theme:{id:themeId},translatableResources:connection([{resourceId:own2}])}};
  }
  assert.match(doc,/translatableResourcesByIds/);
  assert.deepEqual(v.ids, v.ids.includes(own)?[own]:[own2]);
  assert.ok(!v.ids.includes(foreign));assert.equal(v.first,v.ids.length);
  return {data:{translatableResourcesByIds:connection(v.ids.map(id=>resource(id,[field('title'),field('link','https://shop.invalid','URI')])))}};
 });
 const p1=await scanThemeCatalogPage(mock,args);
 assert.equal(p1.nextCursor,'p2');assert.equal(p1.otherThemes,1);
 assert.equal(p1.resources[0].resourceId,own);
 assert.deepEqual(p1.resources[0].counts,{fields:2,translated:0,missing:1,outdated:0,excluded:1,assigned:0,available:1,blocked:0});
 assert.equal(p1.resources[0].fields,undefined);
 const p2=await scanThemeCatalogPage(mock,{...args,after:p1.nextCursor});
 assert.equal(p2.nextCursor,null);assert.equal(p2.resources[0].resourceId,own2);
 assert.equal(mock.calls.length,4);
 assert.ok(mock.calls.every(c=>!c.document.includes('nestedTranslatableResources')));
});

test('12U: page with only another theme makes no detail request and preserves pagination',async()=>{
 const mock=fake(()=>({data:{theme:{id:themeId},translatableResources:connection([{resourceId:foreign}],true,'next')}}));
 const result=await scanThemeCatalogPage(mock,args);
 assert.deepEqual(result.resources,[]);assert.equal(result.nextCursor,'next');assert.equal(result.otherThemes,1);assert.equal(mock.calls.length,1);
});

test('12U: draft reservations and market-only translations retain existing classification',async()=>{
 const draft={id:'d1',resourceGid:own,status:'DRAFT',archived:false,fields:[{key:'pending',status:'NEEDS_REVIEW'}]};
 const mock=fake((doc,v)=>doc.includes('AcaThemeStudioCatalog')?{data:{theme:{id:themeId},translatableResources:connection([{resourceId:own}])}}:
  {data:{translatableResourcesByIds:connection([resource(own,[field('pending'),field('current'),field('market')],[{key:'current',value:'Current',outdated:false,market:null},{key:'market',value:'Market',outdated:false,market:{id:'m'}}])])}});
 const result=await scanThemeCatalogPage(mock,{...args,drafts:new Map([[own,draft]])});
 assert.equal(result.resources[0].counts.assigned,1);
 assert.equal(result.resources[0].counts.translated,1);
 assert.equal(result.resources[0].counts.available,1);
 assert.equal(result.resources[0].draft.id,'d1');
});

test('12U: unknown GIDs are reported without guessing theme identity or retrieving text',async()=>{
 const mock=fake(()=>({data:{theme:{id:themeId},translatableResources:connection([{resourceId:'gid://shopify/UnexpectedThemeType/123'}])}}));
 const report=await scanThemeCatalogPage(mock,args);
 assert.equal(report.unknown,1);assert.equal(report.resources.length,0);assert.equal(mock.calls.length,1);
});

test('12U: malformed pages, repeated cursors, and empty next pages fail closed',async()=>{
 for(const bad of [
  {data:{theme:{id:themeId},translatableResources:{nodes:[]}}},
  {data:{theme:{id:themeId},translatableResources:connection([{resourceId:own}],true,'prior')}},
  {data:{theme:{id:themeId},translatableResources:connection([],true,'next')}},
  {data:{theme:{id:themeId},translatableResources:connection([{resourceId:own},{resourceId:own}])}},
  {data:{theme:{id:'wrong'},translatableResources:connection([])}},
  {errors:[{message:'THROTTLED'}],data:null}
 ])await assert.rejects(scanThemeCatalogPage(fake(()=>bad),{...args,after:'prior'}));
});

test('12U: scoped details fail closed if Shopify omits or introduces a foreign resource',async()=>{
 for(const detail of [connection([]),connection([resource(foreign)]),connection([resource(own)],true,'next')]){
  const mock=fake(doc=>doc.includes('AcaThemeStudioCatalog')?{data:{theme:{id:themeId},translatableResources:connection([{resourceId:own}])}}:{data:{translatableResourcesByIds:detail}});
  await assert.rejects(scanThemeCatalogPage(mock,args));
 }
});

test('12U: details reject other-theme IDs before querying and verify returned identity',async()=>{
 const mock=fake(()=>({data:{theme:{id:themeId},translatableResource:resource(own)}}));
 await assert.rejects(readThemeStudioDetail(mock,{...args,resourceId:foreign}));
 assert.equal(mock.calls.length,0);
 const result=await readThemeStudioDetail(mock,{...args,resourceId:own});
 assert.equal(result.fields[0].sourcePreview,'Testo di prova');
 await assert.rejects(readThemeStudioDetail(mock,{...args,resourceId:own2}));
});

test('12U: parent field count is diagnostic only and never added to scoped coverage',async()=>{
 const mock=fake(()=>({data:{theme:{id:themeId},translatableResource:{resourceId:themeId,translatableContent:Array.from({length:6084},(_,i)=>({key:String(i)}))}}}));
 assert.equal(await readThemeParentFieldCount(mock,themeId),6084);
 const ui=read('app/lib/theme-studio.tsx');
 assert.match(ui,/non sommati ai conteggi/);
 assert.match(ui,/const verified=!!report&&complete&&rows.length>0/);
 assert.match(ui,/Copertura del tema da verificare/);
 assert.match(ui,/verified&&denominator\?\(Math\.round\(totals\.translated\*1000\/denominator\)\/10\)/);
 assert.match(ui,/MAX_PAGES_PER_CATEGORY=40/);
});

test('12U: publication and system context map to existing routes; sidebar preserves all functions',()=>{
 assert.equal(WORKSPACE_GROUPS.flatMap(g=>g.pages).length,12);
 assert.equal(currentWorkspacePage('review','ALL'),'review');
 assert.equal(currentWorkspacePage('review','APPROVED'),'publish');
 assert.equal(currentWorkspacePage('review','PUBLISHED'),'publish');
 assert.equal(currentWorkspacePage('review','REJECTED'),'review');
 assert.equal(currentWorkspacePage('budget','ALL'),'usage');
 assert.equal(currentWorkspacePage('ai-core','ALL'),'settings');
 assert.ok(matchesJobStatus('STANDARD','RUNNING','ACTIVE'));
 assert.ok(!matchesJobStatus('STANDARD','FAILED','ACTIVE'));
 assert.ok(matchesJobStatus('STANDARD','COMPLETED','DONE'));
 assert.ok(matchesJobStatus('THEME','PARTIAL_REVIEW','ACTIVE'));
 assert.ok(matchesJobStatus('THEME','PUBLISHED','DONE'));
 assert.ok(!matchesJobStatus('THEME','APPROVED','DONE'));
 assert.ok(matchesJobStatus('THEME','FAILED','FAILED'));
 const ui=read('app/routes/app._index.tsx');
 assert.match(ui,/navigationLocked=Boolean\(busyAction\)/);
 assert.match(ui,/const navigateWorkspace=\(page:WorkspacePage\)=>confirmReviewExit/);
 assert.match(ui,/activeTab==="review"&&editorDirty/);
 assert.match(ui,/contextAction\("published"/);
 assert.match(ui,/contextAction\("approved"/);
 assert.match(ui,/contextAction\("theme"/);
 assert.match(ui,/data-glossary-view=\{glossaryView\}/);
 assert.match(ui,/data-market-view=\{marketView\}/);
 const css=read('app/lib/workspace-navigation.css');
 for(const color of ['#133C99','#28B58D','#F99F46','#F5F3E9'])assert.ok(css.includes(color));
});

test('12W.1 parent source evidence matches exact full source and key, not truncated previews or foreign theme fields',async()=>{
 const evidenceUrl=moduleUrl('app/lib/theme-coverage-evidence.ts');
 const {reconcileThemeCoverage}=await import(evidenceUrl);
 const {readThemeParentEvidence}=await import(moduleUrl('app/lib/theme-catalog.server.ts',{'./theme-resource-identity':idsUrl,'./theme-studio-domain':domainUrl,'./theme-coverage-evidence':evidenceUrl}));
 const shared=field('section.title','Titolo');
 const long='a'.repeat(800);
 const owned=[shared,field('description',long+'x'),field('link','https://shop.invalid','URI')];
 const parent=[{...shared,digest:'different-resource-digest'},field('description',long+'y'),field('different-key','Titolo'),field('foreign-only','Un altro tema'),field('link','https://shop.invalid','URI')];
 const mock=fake((doc,v)=>{
  if(doc.includes('AcaThemeStudioCatalog'))return {data:{theme:{id:themeId},translatableResources:connection([{resourceId:own},{resourceId:foreign}])}};
  if(doc.includes('AcaThemeStudioScopedDetails')){
   assert.deepEqual(v.ids,[own]);
   return {data:{translatableResourcesByIds:connection([resource(own,owned)])}};
  }
  assert.match(doc,/AcaThemeStudioParentEvidence/);
  assert.equal(v.themeId,themeId);assert.equal(v.locale,'en');
  return {data:{theme:{id:themeId},translatableResource:resource(themeId,parent)}};
 });
 const page=await scanThemeCatalogPage(mock,{...args,includeEvidence:true});
 assert.equal(page.signatures.length,2);
 assert.ok(page.signatures.every(s=>/^[a-f0-9]{64}$/.test(s)));
 assert.equal(page.resources[0].fields,undefined);
 assert.equal(page.resources[0].counts.fields,3);
 const evidence=await readThemeParentEvidence(mock,themeId,'en');
 assert.equal(evidence.parentFields,5);
 assert.equal(evidence.excluded,1);
 assert.deepEqual(reconcileThemeCoverage(evidence,new Set(page.signatures),true),{state:'complete',eligible:4,excluded:1,matched:1,unmatched:3});
 assert.deepEqual(reconcileThemeCoverage(evidence,new Set(page.signatures),false),{state:'partial',eligible:4,excluded:1,matched:null,unmatched:null});
 assert.equal(reconcileThemeCoverage({...evidence,eligible:999},new Set(),true),null);
 assert.equal(reconcileThemeCoverage({...evidence,signatures:null},new Set(),true).state,'partial');
 assert.equal(page.resources[0].counts.available,2);
 await assert.rejects(readThemeParentEvidence(fake(()=>({data:{theme:{id:themeId},translatableResource:resource(foreign,owned)}})),themeId,'en'));
 await assert.rejects(readThemeParentEvidence(fake(()=>({data:{theme:{id:themeId},translatableResource:resource(themeId,[shared,shared])}})),themeId,'en'));
});
test('12W.1 source evidence fails closed on malformed or incomplete signature lists',async()=>{
 const {validThemeSignatures,reconcileThemeCoverage,MAX_THEME_EVIDENCE}=await import(moduleUrl('app/lib/theme-coverage-evidence.ts'));
 const signature='a'.repeat(64);
 assert.equal(validThemeSignatures([signature],1),true);
 assert.equal(validThemeSignatures([signature],2),false);
 assert.equal(validThemeSignatures(['bad'],1),false);
 assert.equal(validThemeSignatures(Array(MAX_THEME_EVIDENCE+1).fill(signature),MAX_THEME_EVIDENCE+1),false);
 assert.deepEqual(reconcileThemeCoverage({parentFields:0,eligible:0,excluded:0,signatures:[]},new Set(),true),{state:'complete',eligible:0,excluded:0,matched:0,unmatched:0});
 assert.equal(reconcileThemeCoverage({parentFields:1,eligible:1,excluded:0,signatures:['bad']},new Set(),true).state,'partial');
 const ui=read('app/lib/theme-studio.tsx');
 assert.match(ui,/signatureCount\+expected>MAX_THEME_EVIDENCE/);
 assert.match(ui,/evidenceComplete&&reports.length===THEME_CATEGORIES.length&&reports.every\(c=>c.complete&&c.unknown===0\)/);
 assert.match(ui,/campi testuali diretti senza corrispondenza esatta nelle categorie/);
 assert.match(ui,/Non è una prova di identità delle risorse Shopify/);
});

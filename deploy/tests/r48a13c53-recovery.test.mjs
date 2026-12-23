import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read=p=>readFileSync(p,'utf8');
function moduleUrl(path,imports={}){
 let js=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [name,url] of Object.entries(imports))js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(url));
 return 'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
}
const identity=moduleUrl('app/lib/theme-resource-identity.ts');
const domain=moduleUrl('app/lib/theme-studio-domain.ts',{'./theme-resource-identity':identity});
const {inspectMissingThemeField}=await import(moduleUrl('app/lib/theme-source-recovery.server.ts',{'./theme-resource-identity':identity,'./theme-studio-domain':domain}));
const gid='gid://shopify/OnlineStoreThemeJsonTemplate/collection?theme_id=123';
const old={key:'old',digest:'saved',sourceValue:'Ceramiche',translatedValue:'Ceramics',itemStatus:'APPROVED'};
const draft={id:'draft',resourceGid:gid,themeId:'123',sourceLocale:'it',targetLocale:'en',selectedFields:[old,{key:'assigned'}]};
const source=key=>({key,value:'Ceramiche',locale:'it',type:'SINGLE_LINE_TEXT_FIELD',digest:'d-'+key});
const target=(key,value)=>({key,value,locale:'en',outdated:false,market:null});
const graphql=(fields,translations=[],theme='123')=>async()=>({json:async()=>({data:{theme:{id:'gid://shopify/OnlineStoreTheme/'+theme},translatableResource:{resourceId:gid,translatableContent:fields,translations}}})});
test('13C.5.3 recovery searches only the exact theme resource, rejects present or unverified old key',async()=>{
 assert.equal((await inspectMissingThemeField(graphql([source('old')]),draft,old)).code,'FIELD_PRESENT');
 assert.equal((await inspectMissingThemeField(graphql([] ,[], '987'),draft,old)).code,'SOURCE_UNAVAILABLE');
 const missing=await inspectMissingThemeField(graphql([]),draft,old);
 assert.equal(missing.code,'FIELD_MISSING');assert.equal(missing.total,0);
});
test('13C.5.3 recovery excludes technical/duplicate keys and blocks conflicting translations and assigned fields',async()=>{
 const found=await inspectMissingThemeField(graphql([source('new'),source('assigned'),source('conflict'),source('dupe'),source('dupe'),{...source('url'),value:'https://example.com'},source('ambiguous')],[target('conflict','Different'),target('ambiguous','A'),target('ambiguous','B')]),draft,old);
 const byKey=Object.fromEntries(found.candidates.map(c=>[c.key,c]));
 assert.equal(byKey.new.eligible,true);assert.equal(byKey.assigned.reason,'ALREADY_ASSIGNED');assert.equal(byKey.conflict.reason,'EXISTING_TRANSLATION');assert.equal(byKey.ambiguous.reason,'TARGET_UNAVAILABLE');assert.equal(byKey.dupe,undefined);assert.equal(byKey.url,undefined);
 const only=await inspectMissingThemeField(graphql([source('new'),source('other')]),draft,old,'','new');
 assert.deepEqual(only.candidates.map(c=>c.key),['new']);
});
test('13C.5.3 snapshot endpoint is shop-scoped, uses no provider or Shopify write, and is additive',()=>{
 const route=read('app/routes/api.shopify.scan-snapshot.ts');
 assert.equal((route.match(/authenticate.admin\(request\)/g)||[]).length,2);
 assert.equal((route.match(/shop_kind:\{shop:session.shop,kind\}/g)||[]).length,2);
 assert.doesNotMatch(route,/admin.graphql|translationsRegister|DeepL|provider/);
 assert.match(read('prisma/migrations/20261223190000_scan_snapshot/migration.sql'),/PRIMARY KEY \("shop", "kind"\)/);
});

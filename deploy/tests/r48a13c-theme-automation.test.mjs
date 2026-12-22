import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {themeFieldOrigin,themeDraftOrigin} from '../../app/lib/automation-studio-domain.ts';
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const moduleUrl=(path,imports={})=>{
 let out=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of Object.entries(imports))out=out.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return 'data:text/javascript;base64,'+Buffer.from(out).toString('base64');
};
const idsUrl=new URL('../../app/lib/theme-resource-identity.ts',import.meta.url).href;
const domainUrl=moduleUrl('app/lib/theme-studio-domain.ts',{'./theme-resource-identity':idsUrl});
const {automationCandidate,assertAutomationTheme,verifyAutomationField}=await import(moduleUrl('app/lib/theme-catalog.server.ts',{'./theme-resource-identity':idsUrl,'./theme-studio-domain':domainUrl,'./theme-coverage-evidence':moduleUrl('app/lib/theme-coverage-evidence.ts')}));
const source={key:'title',type:'SINGLE_LINE_TEXT_FIELD',locale:'it',value:'Ciao',digest:'abc'};
test('only new eligible text without any target entry can be automated',()=>{
 assert.equal(automationCandidate(source,[]).characters,4);
 for(const market of [null,{id:'m'}])for(const outdated of [true,false])assert.equal(automationCandidate(source,[{key:'title',value:'',market,outdated}]),null);
 for(const value of ['https://example.com','{{ count }}','<script>bad</script>','x'.repeat(2001)])assert.equal(automationCandidate({...source,value},[]),null);
 assert.equal(automationCandidate({...source,locale:'en'},[]),null);
});
test('fresh gateway rejects unpublished theme, wrong locale and stale digest',async()=>{
 const id='gid://shopify/OnlineStoreTheme/123';
 const gid='gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=123';
 const identity={theme:{id,role:'MAIN'},shopLocales:[{locale:'it',primary:true},{locale:'en',published:true}]};
 const admin=data=>({graphql:async()=>({json:async()=>({data})})});
 assert.equal(await assertAutomationTheme(admin(identity),'123'),id);
 await assert.rejects(assertAutomationTheme(admin({...identity,theme:{id,role:'UNPUBLISHED'}}),'123'));
 await assert.rejects(assertAutomationTheme(admin({...identity,shopLocales:[{locale:'it',primary:true}]}),'123'));
 const both={...identity,translatableResource:{resourceId:gid,translatableContent:[source],translations:[]}};
 assert.equal((await verifyAutomationField(admin(both),'123',gid,'title','abc')).sourceValue,'Ciao');
 assert.equal(await verifyAutomationField(admin(both),'123',gid,'title','changed'),null);
});
test('origin is per field and mixed drafts are explicitly identified',()=>{
 assert.equal(themeFieldOrigin({}),'MANUAL');
 assert.equal(themeFieldOrigin({creationOrigin:'AUTOMATIC'}),'AUTOMATIC');
 assert.equal(themeDraftOrigin([{}, {creationOrigin:'AUTOMATIC'}]),'MIXED');
 assert.equal(themeDraftOrigin([{creationOrigin:'AUTOMATIC'}]),'AUTOMATIC');
});
test('gateway and automated generation have no Shopify mutation, approval or publication path',()=>{
 const gateway=read('app/routes/internal.shopify.theme-automation.ts');
 const service=read('backend/src/translation-jobs/theme-automation.service.ts');
 assert.match(gateway,/timingSafeEqual/);
 assert.doesNotMatch(gateway,/translationsRegister|mutation\s/);
 assert.match(service,/getProvider\('DEEPL'\)/);
 assert.match(service,/validated.passed\?'NEEDS_REVIEW':'VALIDATION_FAILED'/);
 assert.match(service,/lockTranslationScope/);
 assert.doesNotMatch(service,/translationsRegister|publishApproved|\.enqueue\(/);
});

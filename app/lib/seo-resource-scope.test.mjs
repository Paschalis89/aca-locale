import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isSeoScanResource,matchesSeoScan} from './seo-resource-scope.ts';
test('exact scan supports numeric metaobject and standard GIDs only',()=>{
 assert.ok(isSeoScanResource('METAOBJECT','gid://shopify/Metaobject/123'));
 assert.ok(isSeoScanResource('PRODUCT','gid://shopify/Product/123'));
 for(const [type,gid] of [['METAOBJECT','gid://shopify/Product/123'],['PRODUCT','gid://shopify/Product/123?x=1'],['PRODUCT','https://shop/123'],['ALL','gid://shopify/Product/123'],['constructor','gid://shopify/Product/123']])assert.equal(isSeoScanResource(type,gid),false);
});
test('response scope must equal the original selected resource and locale',()=>{
 const target={gid:'gid://shopify/Metaobject/123',resourceType:'METAOBJECT',locale:'en',title:'Test'};
 const result={gid:target.gid,resourceType:target.resourceType,targetLocale:'en',scanScope:'RESOURCE',persisted:true,scannedAt:new Date().toISOString(),fields:[{key:'seo_title',type:'TEXT',sourceValue:'Titolo',translatedValue:null,status:'MISSING'}]};
 assert.ok(matchesSeoScan(target,result));
 for(const changed of [{gid:'gid://shopify/Metaobject/124'},{targetLocale:'fr'},{scanScope:'ALL'},{persisted:false},{fields:[{key:'invalid'}]}])assert.equal(matchesSeoScan(target,{...result,...changed}),false);
});
test('Shopify is queried exactly once for the content GID and never via a list',async()=>{
 const {fetchSingleTranslationResource}=await import('./shopify-translation-scanner.server.ts');
 const gid='gid://shopify/Metaobject/123',calls=[];
 const admin={graphql:async(query,args)=>{calls.push({query,args});return new Response(JSON.stringify({data:{translatableResource:{resourceId:gid,translatableContent:[],translations:[]}}}));}};
 await fetchSingleTranslationResource(admin,gid,'en');
 assert.equal(calls.length,1);
 assert.match(calls[0].query,/translatableResource\(resourceId: \$resourceId\)/);
 assert.doesNotMatch(calls[0].query,/translatableResources\(/);
 assert.deepEqual(calls[0].args.variables,{resourceId:gid,targetLocale:'en'});
 const mismatch={graphql:async()=>new Response(JSON.stringify({data:{translatableResource:{resourceId:'gid://shopify/Metaobject/999',translatableContent:[],translations:[]}}}))};
 await assert.rejects(fetchSingleTranslationResource(mismatch,gid,'en'));
});

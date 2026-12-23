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
test('normal scanner accepts exact numeric IDs, GIDs and verified product URLs',async()=>{
 const {normalizeScanResourceId,scanAvailabilityKey,exactScanSummary}=await import('./seo-resource-scope.ts');
 assert.equal(normalizeScanResourceId('METAOBJECT',' 123 '),'gid://shopify/Metaobject/123');
 assert.equal(normalizeScanResourceId('COLLECTION','gid://shopify/Collection/123'),'gid://shopify/Collection/123');
 assert.equal(normalizeScanResourceId('ARTICLE','gid://shopify/Product/123'),null);
 assert.equal(normalizeScanResourceId('PRODUCT','https://admin.shopify.com/store/demo/products/123','demo.myshopify.com'),'gid://shopify/Product/123');
 assert.equal(normalizeScanResourceId('PRODUCT','https://admin.shopify.com/store/other/products/123','demo.myshopify.com'),null);
 for(const id of ['','0','001','1?x=3','https://example.com/123'])assert.equal(normalizeScanResourceId('METAOBJECT',id),null);
 assert.equal(normalizeScanResourceId('constructor','123'),null);
 const gid='gid://shopify/Metaobject/123';
 const exact=new URLSearchParams(scanAvailabilityKey('METAOBJECT','fr',gid));
 assert.deepEqual(Object.fromEntries(exact),{type:'METAOBJECT',locale:'fr',resource:gid});
 const product=new URLSearchParams(scanAvailabilityKey('PRODUCT','en','gid://shopify/Product/123'));
 assert.equal(product.get('product'),'gid://shopify/Product/123');
 assert.equal(product.get('resource'),null);
 const summary=exactScanSummary({fields:['EMPTY_SOURCE','TRANSLATED','MISSING','OUTDATED'].map(status=>({status}))});
 assert.deepEqual(summary,{resources:1,fields:4,emptySource:1,missing:1,translated:1,outdated:1,actionableFields:3,coverage:33});
});

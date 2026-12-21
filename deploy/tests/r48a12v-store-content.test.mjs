import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectedStoreResourceIds, filterResourceGroup, isStoreResourceId } from '../../backend/src/translation-jobs/store-content-scope.ts';
import { selectedBatch, toggleContent, reconcilePage } from '../../app/lib/store-content-domain.ts';

const id=n=>'gid://shopify/Article/'+n;
test('12V strict selected resources: exact type, unambiguous product scope and no empty fallback',()=>{
  assert.deepEqual(selectedStoreResourceIds([id(1),id(2)],['ARTICLE']),[id(1),id(2)]);
  assert.equal(selectedStoreResourceIds(undefined,['ARTICLE']),undefined);
  for(const scope of [null,[],[id(1),id(1)],['gid://shopify/Product/1'],['1'],[id(0)],Array.from({length:101},(_,i)=>id(i+1))])
    assert.throws(()=>selectedStoreResourceIds(scope,['ARTICLE']));
  assert.throws(()=>selectedStoreResourceIds([id(1)],['ARTICLE','PAGE']));
  assert.throws(()=>selectedStoreResourceIds(['gid://shopify/Product/2'],['PRODUCT'],'gid://shopify/Product/1'));
  assert.deepEqual(selectedStoreResourceIds(['gid://shopify/Product/1'],['PRODUCT'],'gid://shopify/Product/1'),['gid://shopify/Product/1']);
  assert.ok(isStoreResourceId('METAOBJECT','gid://shopify/Metaobject/1'));
});
test('12V filters exclusive resource buckets before pagination',()=>{
  const rows=[{bucket:'needsWork'},{bucket:'assignedOnly'},{bucket:'complete'},{bucket:'noText'}];
  assert.deepEqual(filterResourceGroup(rows,'resources'),rows);
  assert.deepEqual(filterResourceGroup(rows,'resources-needs-work'),[rows[0]]);
  assert.deepEqual(filterResourceGroup(rows,'resources-assigned'),[rows[1]]);
  assert.deepEqual(filterResourceGroup(rows,'resources-complete'),[rows[2]]);
  assert.deepEqual(filterResourceGroup(rows,'resources-no-text'),[rows[3]]);
});
test('12V selection survives pagination, never chooses a zero count, caps batch and reconciles stale counts',()=>{
  let s=toggleContent({},id(1),'First',300);
  s=toggleContent(s,id(2),'Second',250);
  s=toggleContent(s,id(3),'Already assigned',0);
  assert.deepEqual(selectedBatch(s),{gids:[id(1),id(2)],fields:550,maxItems:500});
  s=reconcilePage(s,[{gid:id(1),title:'First',available:0}]);
  assert.deepEqual(selectedBatch(s),{gids:[id(2)],fields:250,maxItems:250});
  s=toggleContent(s,id(2),'Second',250);
  assert.deepEqual(selectedBatch(s),{gids:[],fields:0,maxItems:0});
  for(let i=1;i<=110;i++)s=toggleContent(s,id(i),'Content '+i,1);
  assert.equal(selectedBatch(s).gids.length,100);
});
test('12V selected scope is preserved inside tenant-bound locked admission and diagnostics',()=>{
  const service=readFileSync('backend/src/translation-jobs/translation-jobs.service.ts','utf8');
  const create=service.slice(service.indexOf('async create('),service.indexOf('async createFromShopifyChange('));
  assert.match(create,/selectedStoreResourceIds\(body.shopifyResourceIds, resourceTypes, shopifyProductId\)/);
  assert.match(service,/shopifyResourceId: \{ in: selectedIds \}/);
  assert.equal((create.match(/fieldScope\(shop.id, sourceLocale, resourceTypes, shopifyProductId, selectedIds\)/g)||[]).length,2);
  assert.ok(create.indexOf('lockTranslationScope(tx, shop.id, targetLocale)')<create.indexOf('filterUnclaimedSnapshots'));
  assert.match(create,/type: \{ not: 'URI' \}/);
  assert.match(service,/filterResourceGroup\(plan.resources, group\)/);
  assert.match(service,/resource \? \[resource\] : undefined/);
});
test('12V UI requires explicit confirmation, locks in-flight submissions, uses scope, and opens exact claims',()=>{
  const ui=readFileSync('app/routes/app._index.tsx','utf8');
  const panel=readFileSync('app/lib/store-content-studio.tsx','utf8');
  assert.match(ui,/shopifyResourceIds:ids,maxItems/);
  assert.match(ui,/ids\[0\]!==singleGid/);
  assert.match(panel,/!confirm\)return/);
  assert.match(panel,/lock.current=true/);
  assert.match(panel,/onClick=\{\(\)=>void submit\(\)\}/);
  assert.match(panel,/openClaim\(claim\)/);
  assert.match(panel,/params.set\("resource",resource.gid\)/);
  assert.doesNotMatch(panel,/translationsRegister|publishApproved|\/publication\/confirm/);
});

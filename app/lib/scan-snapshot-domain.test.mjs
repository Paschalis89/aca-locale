import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeScanSnapshot} from './scan-snapshot-domain.ts';
import {planManualBatch} from './theme-manual-batch.ts';

test('store snapshot restores precisely the locale, resource type and targeted product without storing content',()=>{
  const snap={locale:'en',resourceType:'PRODUCT',productId:'gid://shopify/Product/123',summary:{resources:1,fields:10,missing:3,outdated:1,secret:'ignored'},sourceValue:'private'};
  assert.deepEqual(sanitizeScanSnapshot('STORE',snap),{locale:'en',resourceType:'PRODUCT',productId:snap.productId,summary:{resources:1,fields:10,missing:3,outdated:1}});
  assert.equal(sanitizeScanSnapshot('STORE',{...snap,resourceType:'ARTICLE'}),null);
  assert.equal(sanitizeScanSnapshot('STORE',{...snap,locale:'it'}),null);
  assert.equal(sanitizeScanSnapshot('STORE',{...snap,summary:{...snap.summary,missing:-1}}),null);
});
test('theme snapshot stores only resource summaries, no translatable content or signed evidence',()=>{
  const types=['ONLINE_STORE_THEME_JSON_TEMPLATE','ONLINE_STORE_THEME_SECTION_GROUP','ONLINE_STORE_THEME_LOCALE_CONTENT','ONLINE_STORE_THEME_SETTINGS_DATA_SECTIONS','ONLINE_STORE_THEME_SETTINGS_CATEGORY','ONLINE_STORE_THEME_APP_EMBED'];
  const row={resourceId:'gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=123',category:types[0],counts:{fields:1,missing:1,translated:0,outdated:0,excluded:0,assigned:0,available:1,blocked:0},draft:null,fields:[{sourceValue:'private'}]};
  const snap={themeId:'gid://shopify/OnlineStoreTheme/123',locale:'en',rows:[row],report:{categories:types.map(type=>({type,complete:true,unknown:0,otherThemes:0,scanned:1,pages:1})),parentFields:1,coverageEvidence:{signature:'secret'}}};
  const sanitized=sanitizeScanSnapshot('THEME',snap);
  assert.equal(sanitized.rows.length,1);assert.equal(sanitized.rows[0].fields,undefined);assert.equal(sanitized.report.coverageEvidence,null);
  assert.equal(sanitizeScanSnapshot('THEME',{...snap,rows:[row,row]}),null);
  assert.equal(sanitizeScanSnapshot('THEME',{...snap,themeId:'no-theme'}),null);
});
test('obsolete fields are never translated by bulk selection',()=>{
  assert.deepEqual(planManualBatch({status:'PARTIAL_REVIEW',selectedFields:[{key:'old',digest:'1',itemStatus:'OBSOLETE'},{key:'new',digest:'2',itemStatus:'PENDING'}]}),[{key:'new',digest:'2'}]);
});

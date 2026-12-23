import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSeoField, seoFieldType, summarizeSeoAudit } from './international-seo.ts';

test('recognizes Shopify meta fields but not ordinary product title', () => {
  assert.equal(seoFieldType('meta_title'), 'TITLE');
  assert.equal(seoFieldType('seo_description'), 'DESCRIPTION');
  assert.equal(seoFieldType('title'), 'OTHER');
});
test('warns when the SEO title is over 60 characters', () => {
  const result = auditSeoField({key:'meta_title', locale:'en', value:'A'.repeat(61)});
  assert.equal(result.status, 'REVIEW');
  assert.equal(result.findings[0].code, 'TITLE_LENGTH');
});
test('warns for short meta descriptions', () => {
  assert.equal(auditSeoField({key:'meta_description',locale:'ja',value:'Short text'}).status, 'REVIEW');
});
test('rejects empty or invalid slug', () => {
  assert.equal(auditSeoField({key:'handle',locale:'en',value:''}).status, 'ERROR');
  assert.equal(auditSeoField({key:'handle',locale:'en',value:'bad slug'}).findings[0].code, 'INVALID_SLUG');
});
test('checks image ALT text without changing the source', () => {
  const value = 'Photo of an artisan plate';
  assert.equal(auditSeoField({key:'image_alt',locale:'en',value}).findings[0].code, 'REDUNDANT_ALT');
  assert.equal(value, 'Photo of an artisan plate');
});
test('does not label unknown field keys as SEO errors', () => {
  assert.equal(auditSeoField({key:'body_html',locale:'en',value:''}).status, 'NOT_APPLICABLE');
});
test('counts findings only from relevant fields', () => {
  const result = summarizeSeoAudit([{key:'meta_title',locale:'en',value:'Sample optimized title for a handcrafted ceramic plate'}, {key:'body_html',locale:'en',value:''}]);
  assert.equal(result.evaluated, 1);
  assert.equal(result.passing, 1);
});

import {studioRows,displayCounts,filterStudioRows,findingText,suggestedRange} from './international-seo.ts';
const base={id:'a',key:'meta_title',sourceValue:'Titolo italiano',sourceLocale:'it',resourceType:'PRODUCT',gid:'gid://shopify/Product/123',title:'Vietri',status:'TRANSLATED',translatedValue:'A wonderful handmade ceramic artwork',scannedAt:'2026-12-21',translationUpdatedAt:null,candidate:null};
test('SEO studio distinguishes untranslated, outdated, editorial warnings and empty sources',()=>{
  const rows=studioRows([base,{...base,id:'b',status:'MISSING',translatedValue:null,candidate:{id:'item',jobId:'job',status:'APPROVED',value:'New'}} ,{...base,id:'c',status:'OUTDATED'},{...base,id:'d',translatedValue:'Short'},{...base,id:'e',translatedValue:null},{...base,id:'f',status:'EMPTY_SOURCE',sourceValue:''},{...base,id:'g',key:'body_html'}],'en');
  assert.deepEqual(rows.map(r=>r.result),['PASS','MISSING','OUTDATED','REVIEW','ERROR','EMPTY_SOURCE']);
  assert.deepEqual(displayCounts(rows),{total:6,missing:2,attention:2,pass:1,empty:1,optional:0,duplicates:0});
  assert.equal(rows[1].translatedValue,null);
});
test('filters search and group counts from the same rows',()=>{
  const rows=studioRows([{...base,id:'p'},{...base,id:'m',status:'MISSING',translatedValue:null},{...base,id:'r',translatedValue:'Short',resourceType:'PAGE',title:'Altro'}],'en');
  const f={status:'ALL',type:'ALL',field:'ALL',search:''};
  assert.deepEqual(filterStudioRows(rows,f).map(r=>r.id),['m','r','p']);
  assert.deepEqual(filterStudioRows(rows,{...f,status:'TRANSLATION',search:'vietri'}).map(r=>r.id),['m']);
  assert.deepEqual(filterStudioRows(rows,{...f,status:'QUALITY',type:'PAGE'}).map(r=>r.id),['r']);
  assert.deepEqual(filterStudioRows(rows,{...f,status:'QUALITY',type:'PRODUCT'}),[]);
});
test('SEO warning and indicative ranges are localized',()=>{
  const finding=auditSeoField({key:'meta_title',locale:'en',value:'X'.repeat(61)}).findings[0];
  assert.match(findingText(finding,true),/60 caratteri/);
  assert.equal(findingText(finding,false),finding.message);
  assert.equal(suggestedRange('DESCRIPTION',true),'70–160');
});

import {groupSeoResources,recordedDateRange,isDuplicate} from './international-seo.ts';
test('untranslated handles are optional and not urgent; invalid existing handles remain errors',()=>{
 const rows=studioRows([
  {...base,id:'a',key:'handle',status:'MISSING',translatedValue:null},
  {...base,id:'b',key:'handle',status:'OUTDATED',translatedValue:'valid-slug'},
  {...base,id:'c',key:'handle',status:'OUTDATED',translatedValue:'invalid slug'},
  {...base,id:'d',key:'handle',translatedValue:'invalid slug'},
  {...base,id:'e',key:'handle',sourceValue:'',status:'EMPTY_SOURCE'},
  {...base,id:'f',status:'MISSING',translatedValue:null}
 ],'en');
 assert.deepEqual(rows.map(r=>r.result),['OPTIONAL','OPTIONAL','ERROR','ERROR','EMPTY_SOURCE','MISSING']);
 assert.equal(displayCounts(rows).optional,2);
 assert.deepEqual(filterStudioRows(rows,{status:'ATTENTION',type:'ALL',field:'ALL',search:''}).map(r=>r.id),['f','c','d']);
});
test('duplicates count distinct comparable resources, not multiple fields of one resource or stale text',()=>{
 const rows=studioRows([base,{...base,id:'b',key:'seo_title'},
  {...base,id:'c',gid:'gid://shopify/Product/456',translatedValue:'  A WONDERFUL handmade  ceramic artwork '},
  {...base,id:'d',gid:'gid://shopify/Product/789',status:'OUTDATED'},
  {...base,id:'e',gid:'gid://shopify/Metaobject/1',resourceType:'METAOBJECT'},
  {...base,id:'f',gid:'gid://shopify/Product/987',key:'image_alt'}
 ],'en');
 assert.deepEqual(rows.filter(isDuplicate).map(r=>r.id),['a','b','c']);
 assert.equal(displayCounts(rows).duplicates,3);
 assert.equal(rows[2].result,'REVIEW');
 assert.equal(studioRows([base,{...base,id:'b'}],'en').filter(isDuplicate).length,0);
});
test('resource filtering retains sibling fields and uses type plus full gid',()=>{
 const rows=studioRows([base,{...base,id:'b',key:'handle',status:'MISSING',translatedValue:null},{...base,id:'c',resourceType:'PAGE',status:'MISSING',translatedValue:null}], 'en');
 const matching=filterStudioRows(rows,{status:'OPTIONAL',type:'ALL',field:'HANDLE',search:''});
 const groups=groupSeoResources(rows,matching);
 assert.equal(groups.length,1);
 assert.deepEqual(groups[0].matched.map(r=>r.id),['b']);
 assert.equal(groups[0].fields.length,2);
 assert.equal(groupSeoResources(rows).length,2);
});
test('recorded dates represent the range of available fields, not a single live scan',()=>{
 const rows=studioRows([base,{...base,id:'b',scannedAt:'2026-12-23'},{...base,id:'c',scannedAt:'invalid'}],'en');
 assert.deepEqual(recordedDateRange(rows),{first:'2026-12-21T00:00:00.000Z',last:'2026-12-23T00:00:00.000Z'});
 assert.equal(recordedDateRange([]),null);
});

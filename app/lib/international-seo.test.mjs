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
  assert.deepEqual(displayCounts(rows),{total:6,missing:2,attention:2,pass:1,empty:1});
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

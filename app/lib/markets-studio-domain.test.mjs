import test from 'node:test';
import assert from 'node:assert/strict';
import {displayName, filterLocales, localeCounts, localeStatus} from './markets-studio-domain.ts';
const input=[
 {locale:'fr',name:'French',published:true,primary:false},
 {locale:'de',name:'German',published:false,primary:false},
 {locale:'it',name:'Italian',published:true,primary:true},
 {locale:'en',name:'English',published:true,primary:false},
 {locale:'ja',name:'Japanese',published:false},
 {locale:'xx',name:'Custom locale'},
];
test('language metrics distinguish unknown from explicit false',()=>{
 assert.deepEqual(localeCounts(input),{published:3,unpublished:2,unknown:1});
 assert.equal(localeStatus(input[5]),'unknown');
});
test('primary first, then published then unpublished; no mutation',()=>{
 const rows=filterLocales(input,'','all','it');
 assert.equal(rows[0].locale,'it');
 assert.deepEqual(rows.slice(1,3).map(localeStatus),['published','published']);
 assert.deepEqual(rows.slice(3,5).map(localeStatus),['unpublished','unpublished']);
 assert.equal(rows[5].locale,'xx');
 assert.equal(input[0].locale,'fr');
});
test('search works with Italian, Shopify names, codes and status filters',()=>{
 assert.deepEqual(filterLocales(input,'francese','published','it').map(i=>i.locale),['fr']);
 assert.deepEqual(filterLocales(input,'German','unpublished','it').map(i=>i.locale),['de']);
 assert.deepEqual(filterLocales(input,'IT','unpublished','it').map(i=>i.locale),[]);
 assert.deepEqual(filterLocales(input,'xx','unknown','it').map(i=>i.locale),['xx']);
});
test('localizes region and language without inferring countries',()=>{
 assert.equal(displayName('it','it','language'),'Italiano');
 assert.equal(displayName('JP','it','region'),'Giappone');
 assert.equal(displayName('!!!','it','language','Shopify name'),'Shopify name');
});

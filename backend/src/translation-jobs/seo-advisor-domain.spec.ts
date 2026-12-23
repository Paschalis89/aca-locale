import {describe,expect,it} from 'vitest';
import {knownToken,normalizeSeoReply,plainSeoText,seoAdvisorKind,seoFingerprint} from './seo-advisor-domain.js';
describe('SEO advisor contract',()=>{
 it('accepts title, description and ALT but not URL, arbitrary body or markup',()=>{
  expect(['seo_title','meta_description','image_alt','handle','body_html'].map(seoAdvisorKind)).toEqual(['TITLE','DESCRIPTION','ALT',null,null]);
  for(const unsafe of ['','<p>Text</p>','{{ name }}','{% if %}','x\u0000'])expect(plainSeoText(unsafe,100)).toBe(false);
 });
 it('parses only bounded structured text',()=>{
  const valid={suggestedText:'Vietri ceramics',observations:['Coerente con il testo originale.'],keywordIdeas:['ceramics','ceramics']};
  expect(normalizeSeoReply(JSON.stringify(valid)).keywordIdeas).toEqual(['ceramics']);
  for(const bad of [{...valid,suggestedText:'<a>text</a>'},{...valid,observations:[]},{...valid,keywordIdeas:['x'.repeat(101)]}])expect(()=>normalizeSeoReply(JSON.stringify(bad))).toThrow();
  expect(knownToken(10)).toBe(true);expect(knownToken(undefined)).toBe(false);expect(knownToken(-1)).toBe(false);
 });
 it('fingerprints exact input versions',()=>{
  expect(seoFingerprint({digest:'a',rule:'x'})).toBe(seoFingerprint({digest:'a',rule:'x'}));
  expect(seoFingerprint({digest:'a',rule:'x'})).not.toBe(seoFingerprint({digest:'a',rule:'y'}));
 });
});

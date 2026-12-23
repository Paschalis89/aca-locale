import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReviewPreview, reviewExcerpt, reviewFieldTitle, isBulkReviewEligible, nextReviewKey, changedSpan} from './review-studio.ts';

test('safe preview preserves formatting text and strips ALL attributes including link URLs', () => {
  const tree = parseReviewPreview('<p>Consulta <a href="https://example.invalid/x" onclick="alert(1)">Privacy &amp; policy</a>.<br><strong>Test</strong></p>');
  assert.deepEqual(tree,[{tag:'p',children:['Consulta ',{tag:'a',children:['Privacy & policy']},'.',{tag:'br',children:[]},{tag:'strong',children:['Test']}]}]);
  assert.doesNotMatch(JSON.stringify(tree),/https:|onclick|alert/);
});
test('unsafe, unknown or malformed HTML falls back to escaped source', () => {
  for(const raw of ['<script>alert(1)</script>','<svg><script>alert(1)</script></svg>','<iframe src=x></iframe>','<style>body{display:none}</style>','<p>unclosed','<p><b>x</p></b>','<!DOCTYPE html>','<custom-element>hi</custom-element>']) assert.equal(parseReviewPreview(raw),null,raw);
});
test('attributes, images and encoded markup never become an active resource or markup', () => {
  assert.deepEqual(parseReviewPreview('<img src="https://example.invalid/pixel" onerror="evil()">'),[{tag:'img',children:[]}]);
  assert.deepEqual(parseReviewPreview('&lt;script&gt;evil&lt;/script&gt;'),['<script>evil</script>']);
  assert.deepEqual(parseReviewPreview('<a href="javascript:evil()" style="background:url(x)">Go</a>'),[{tag:'a',children:['Go']}]);
});
test('bounded preview, excerpts and friendly field labels', () => {
  assert.equal(parseReviewPreview('a'.repeat(100001)),null);
  assert.equal(parseReviewPreview('<p>'.repeat(41)+'x'+'</p>'.repeat(41)),null);
  assert.equal(reviewExcerpt('<p>Ceramica &amp; arte</p>'),'Ceramica & arte');
  assert.equal(reviewFieldTitle('body_html','it'),'Descrizione');
  assert.equal(reviewFieldTitle('section.page.documenti','it'),'Campo del tema');
});
test('bulk approval is restricted to validated, clean generated text; contextual flags and invalid reports are excluded', () => {
  const clean={status:'VALIDATED',translatedValue:'Text'};
  assert.equal(isBulkReviewEligible(clean,'PASSED',null),true);
  for(const item of [{...clean,status:'NEEDS_REVIEW'},{...clean,status:'APPROVED'},{...clean,translatedValue:' '},{...clean,aiReviewPassed:false},{...clean,aiReviewErrorMessage:'AI_REVIEW_IN_PROGRESS'},{...clean,aiReviewIssues:{version:'ACA_CONTEXT_REVIEW_V1'}}]) assert.equal(isBulkReviewEligible(item,'PASSED',null),false);
  for(const state of ['BLOCKED','NOT_CHECKED','REVIEW']) assert.equal(isBulkReviewEligible(clean,state,null),false);
  const contextual={...clean,aiReviewIssues:{version:'ACA_CONTEXT_REVIEW_V1'}};
  assert.equal(isBulkReviewEligible(contextual,'PASSED',{requiresHumanReview:true,context:{complete:true},correction:{state:'NONE'}}),false);
  assert.equal(isBulkReviewEligible(contextual,'PASSED',{requiresHumanReview:false,context:{complete:true},correction:{state:'VALIDATED'}}),false);
});
test('advance never guesses an item when selection is missing or empty',()=>{
  assert.equal(nextReviewKey(['a','b','c'],'b'),'c');
  assert.equal(nextReviewKey(['a','b','c'],'c'),'b');
  assert.equal(nextReviewKey(['a'],'a'),null);
  assert.equal(nextReviewKey(['a'],'unknown'),null);
});
test('diff is presentation only, retains original strings',()=>{
  const result=changedSpan('hand painted ceramics','hand-painted ceramics');
  assert.equal(result.prefix+result.removed+result.suffix,'hand painted ceramics');
  assert.equal(result.prefix+result.changed+result.suffix,'hand-painted ceramics');
  assert.equal(result.changed,'-');
});
test('13D.2.2 Shopify rich text preview renders text and formatting, never metadata or live links',()=>{
  const rich=JSON.stringify({type:'root',children:[{type:'paragraph',children:[{type:'text',value:'Ceramica',bold:true},{type:'link',url:'javascript:alert(1)',children:[{type:'text',value:'Scopri'}]}]}]});
  assert.deepEqual(parseReviewPreview(rich),[{tag:'div',children:[{tag:'p',children:[{tag:'strong',children:['Ceramica']},{tag:'a',children:['Scopri']}]}]}]);
  assert.equal(parseReviewPreview('{"type":"root","children":[{"type":"script"}]}'),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogPrice} from './catalog-pricing.ts';
test('exact catalogue prices show the reference translation estimate, including real zero rates',()=>{
  const rules={'OPENAI:exact':{inputPerMillionUsd:2,outputPerMillionUsd:8},'OPENAI:free':{inputPerMillionUsd:0,outputPerMillionUsd:0}};
  assert.deepEqual(catalogPrice(rules,'openai','exact'),{kind:'tokens',input:2,output:8,estimatedUsd:.01});
  assert.equal(catalogPrice(rules,'OPENAI','free').estimatedUsd,0);
});
test('unknown or incomplete model prices are unavailable, not wildcard guesses',()=>{
  const rules={'OPENAI:*':{inputPerMillionUsd:10,outputPerMillionUsd:20},'OPENAI:partial':{inputPerMillionUsd:2},'OPENAI:invalid':{inputPerMillionUsd:-1,outputPerMillionUsd:0}};
  for(const name of ['unknown','partial','invalid'])assert.equal(catalogPrice(rules,'OPENAI',name),null);
  assert.equal(catalogPrice(null,'OPENAI','exact'),null);
});
test('DeepL estimate uses characters, not tokens',()=>{
  assert.deepEqual(catalogPrice({'DEEPL:*':{charactersPerMillionUsd:25}},'DEEPL','*'),{kind:'characters',rate:25,estimatedUsd:.025});
});

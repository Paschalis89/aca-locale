import test from 'node:test';
import assert from 'node:assert/strict';
import { observedModelCost } from './catalog-pricing.ts';
const row={provider:'OPENAI',model:'test',stage:'TRANSLATION',calls:5,successes:4,samples:3,meanInput:1000,meanOutput:500,meanCharacters:0,pricedSamples:2,historicalMeanUsd:0.01};
test('13C.5 forecasts exact model rate from observed successful call',()=>{
  assert.equal(observedModelCost(row,{'OPENAI:test':{inputPerMillionUsd:2,outputPerMillionUsd:4}}),0.004);
  assert.equal(observedModelCost(row,{'OPENAI:*':{inputPerMillionUsd:2,outputPerMillionUsd:4}}),null);
  assert.equal(observedModelCost({...row,samples:0},{'OPENAI:test':{inputPerMillionUsd:2,outputPerMillionUsd:4}}),null);
  assert.equal(observedModelCost({...row,provider:'DEEPL',model:null,meanCharacters:2000},{'DEEPL:*':{charactersPerMillionUsd:25}}),0.05);
});

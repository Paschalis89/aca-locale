import { describe,it,expect } from 'vitest';
import {modelObservations} from './translation-jobs.service.js';
describe('13C.5 measured model cost',()=>{
  it('separates stages and excludes failed and unknown usage from averages',()=>{
    const base={provider:'OPENAI',model:'test',stage:'TRANSLATION',success:true,usageKnown:true,inputTokens:100,outputTokens:20,billedCharacters:0,estimatedCostMicrousd:50};
    const rows=modelObservations([base,{...base,inputTokens:300,estimatedCostMicrousd:null},{...base,success:false,inputTokens:1000},{...base,usageKnown:false,inputTokens:999},{...base,stage:'AI_REVIEW'}]);
    expect(rows[0]).toMatchObject({stage:'TRANSLATION',calls:4,successes:3,samples:2,meanInput:200,meanOutput:20,pricedSamples:1,historicalMeanUsd:0.00005});
    expect(rows[1]).toMatchObject({stage:'AI_REVIEW',samples:1,meanInput:100});
  });
});

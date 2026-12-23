/** Exact saved model tariffs; never describe provider defaults as a model price. */
export function catalogPrice(rules:unknown, provider:string, model:string) {
  if (!rules || typeof rules!=="object" || Array.isArray(rules)) return null;
  const key=provider.toUpperCase()+":"+model;
  const rule=(rules as Record<string,unknown>)[key];
  if (!rule||typeof rule!=="object"||Array.isArray(rule)) return null;
  const rates=rule as Record<string,unknown>;
  const valid=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
  if (provider.toUpperCase()==="DEEPL" && valid(rates.charactersPerMillionUsd)) return {kind:"characters" as const,rate:rates.charactersPerMillionUsd,estimatedUsd:rates.charactersPerMillionUsd/1000};
  if (!valid(rates.inputPerMillionUsd)||!valid(rates.outputPerMillionUsd)) return null;
  return {kind:"tokens" as const,input:rates.inputPerMillionUsd,output:rates.outputPerMillionUsd,estimatedUsd:(rates.inputPerMillionUsd+rates.outputPerMillionUsd)/1000};
}
export type ModelObservation = {
  provider:string;model:string|null;stage:string;calls:number;successes:number;samples:number;
  meanInput:number|null;meanOutput:number|null;meanCharacters:number|null;pricedSamples:number;historicalMeanUsd:number|null;
};
// Estimate a successful provider call, not a bill or a complete multi-call job.
export function observedModelCost(row:ModelObservation,rules:unknown):number|null{
  if(!row.samples)return null;
  const price=catalogPrice(rules,row.provider,row.model??'*');
  if(!price)return null;
  if(price.kind==='characters')return row.meanCharacters==null?null:row.meanCharacters*price.rate/1e6;
  if(row.meanInput==null||row.meanOutput==null||!row.model)return null;
  return (row.meanInput*price.input+row.meanOutput*price.output)/1e6;
}

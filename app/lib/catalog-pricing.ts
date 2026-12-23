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

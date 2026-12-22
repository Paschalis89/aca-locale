// Evidence of matching source texts, not a proof of Shopify resource identity.
// Parent counts are never included in the operational catalog counts.
export const MAX_THEME_EVIDENCE=50000;
export type ParentEvidence={parentFields:number;eligible:number;excluded:number;signatures:string[]|null};
export type CoverageEvidence={state:"complete"|"partial";eligible:number;matched:number|null;unmatched:number|null;excluded:number};
export function validThemeSignatures(value:unknown,expected:number):value is string[]{
  return Array.isArray(value)&&value.length===expected&&value.length<=MAX_THEME_EVIDENCE&&value.every(s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s));
}
export function reconcileThemeCoverage(parent:ParentEvidence,observed:Set<string>,complete:boolean):CoverageEvidence|null{
  if(!Number.isSafeInteger(parent.parentFields)||!Number.isSafeInteger(parent.eligible)||!Number.isSafeInteger(parent.excluded)||
     Math.min(parent.parentFields,parent.eligible,parent.excluded)<0||parent.parentFields!==parent.eligible+parent.excluded)return null;
  if(!complete||!validThemeSignatures(parent.signatures,parent.eligible)||observed.size>MAX_THEME_EVIDENCE)
    return {state:"partial",eligible:parent.eligible,excluded:parent.excluded,matched:null,unmatched:null};
  const matched=parent.signatures.filter(signature=>observed.has(signature)).length;
  return {state:"complete",eligible:parent.eligible,excluded:parent.excluded,matched,unmatched:parent.eligible-matched};
}

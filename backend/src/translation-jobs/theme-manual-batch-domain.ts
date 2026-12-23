export type BatchField = {key:string;digest:string;itemStatus?:string;manualBatchUncertain?:boolean;translatedValue?:string;[key:string]:unknown};
export type BatchKey = {key:string;digest:string};
export type BatchEntry = BatchKey & {characters:number};
export const batchActive = ['QUEUED','RUNNING'];
export const terminalFields = new Set(['NEEDS_REVIEW','APPROVED','PUBLISHED','DISCARDED','REJECTED','VALIDATION_FAILED','OBSOLETE']);
export function safeBatchPlan(value:unknown):BatchKey[] {
  if(!Array.isArray(value)||!value.length||value.length>1000)return [];
  const seen=new Set<string>();
  const result:BatchKey[]=[];
  for(const f of value as BatchField[]){
    if(!f||typeof f.key!=='string'||!f.key||f.key.length>300||typeof f.digest!=='string'||!f.digest||f.digest.length>256||seen.has(f.key))return [];
    seen.add(f.key);
    if(f.manualBatchUncertain||terminalFields.has(f.itemStatus??''))continue;
    if(!['PENDING','FAILED'].includes(f.itemStatus??'PENDING'))return [];
    result.push({key:f.key,digest:f.digest});
  }
  return result;
}
export function batchPlanMatches(a:unknown,b:readonly BatchKey[]){
  return Array.isArray(a)&&a.length===b.length&&a.every((f,i)=>f?.key===b[i].key&&f?.digest===b[i].digest);
}
export function batchDraftStatus(fields:BatchField[]){
  return fields.every(f=>terminalFields.has(f.itemStatus??''))?'NEEDS_REVIEW':'PARTIAL_REVIEW';
}
export function usableQuota(used:number,limit:number,reservedUsed:number,characters:number){
  return Math.max(0,limit-Math.max(used,reservedUsed))>=characters;
}

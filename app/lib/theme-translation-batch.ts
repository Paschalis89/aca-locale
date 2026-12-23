/** A single-work, explicitly confirmed theme sequence. No parallel calls or auto retries. */
type BatchField = {key:string;digest:string;itemStatus?:string};
type BatchDraft = {id:string;status:string;selectedFields:BatchField[]};
export type ThemeBatchField = Readonly<{key:string;digest:string}>;
const finished = new Set(["NEEDS_REVIEW","APPROVED","PUBLISHED","DISCARDED"]);
const retryable = new Set(["PENDING","FAILED","VALIDATION_FAILED"]);
export function planThemeBatch(draft:BatchDraft):ThemeBatchField[] {
  if (!["DRAFT","PARTIAL_REVIEW"].includes(draft.status)||!Array.isArray(draft.selectedFields)||
      draft.selectedFields.length>1000) return [];
  const keys=new Set<string>();
  for (const f of draft.selectedFields) {
    if(!f||typeof f.key!=="string"||!f.key||typeof f.digest!=="string"||!f.digest||keys.has(f.key)||
      (!finished.has(f.itemStatus??"")&&!retryable.has(f.itemStatus??"PENDING")))return [];
    keys.add(f.key);
  }
  return draft.selectedFields.filter(f=>!finished.has(f.itemStatus??"")).map(({key,digest})=>({key,digest}));
}
function samePlan(a:readonly ThemeBatchField[],b:readonly ThemeBatchField[]) {
  return a.length===b.length&&a.every((f,i)=>f.key===b[i].key&&f.digest===b[i].digest);
}
export type ThemeBatchResult = {state:"completed"|"stopped"|"changed"|"failed";completed:number;total:number;error?:string};
export async function executeThemeBatch<T extends BatchDraft>(args:{
  draftId:string;plan:readonly ThemeBatchField[];read:()=>Promise<T>;
  translate:(expected:ThemeBatchField)=>Promise<T>;stopped:()=>boolean;
  onUpdate:(draft:T,completed:number,total:number)=>void;
}):Promise<ThemeBatchResult> {
  const {draftId,plan,read,translate,stopped,onUpdate}=args;
  let completed=0;
  const result=(state:ThemeBatchResult["state"],error?:string):ThemeBatchResult=>({state,completed,total:plan.length,...(error?{error}:{})});
  if(!plan.length||plan.length>1000)return result("changed");
  try {
    let draft=await read();
    for(let i=0;i<plan.length;i++){
      if(stopped())return result("stopped");
      // Stop rather than admit newly added or reordered fields (or retranslate completed work).
      if(draft.id!==draftId||!samePlan(planThemeBatch(draft),plan.slice(i)))return result("changed");
      const expected=plan[i];
      draft=await translate(expected);
      if(draft.id!==draftId||!Array.isArray(draft.selectedFields))return result("changed");
      const matches=draft.selectedFields.filter(f=>f.key===expected.key&&f.digest===expected.digest);
      const field=matches[0];
      if(matches.length!==1)return result("changed");
      if(field.itemStatus!=="NEEDS_REVIEW"){
        onUpdate(draft,completed,plan.length);
        return result("failed");
      }
      completed++;
      onUpdate(draft,completed,plan.length);
    }
    return result("completed");
  } catch(error) {
    return result("failed",error instanceof Error?error.message:undefined);
  }
}

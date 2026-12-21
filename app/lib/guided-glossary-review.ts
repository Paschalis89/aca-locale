export type GuidedOccurrence={id:string;sourceTerm:string;before:string;match:string;after:string;suggestedPassageId:string|null;relatedPassageIds?:string[]};
export type GuidedPassage={id:string;start:number;end:number;text:string};
export type GuidedGroup={id:string;terms:string[];matchingPassageIds?:string[];expectedCount:number;actualCount:number;missingCount:number;occurrences:GuidedOccurrence[]};
export type GuidedPlan={snapshot:string;passages:GuidedPassage[];groups:GuidedGroup[]};
export type GuidedDecision={groupId:string;reason:string;all?:true;occurrenceId?:string;targetPassageId?:string};
export type GuidedExceptions={snapshot:string;decisions:GuidedDecision[]};

export function exceptionCount(group:GuidedGroup,decisions:GuidedDecision[]){
  const matching=decisions.filter(d=>d.groupId===group.id);
  return matching.some(d=>d.all)?group.missingCount:Math.min(group.missingCount,matching.length);
}
export function changeDecision(group:GuidedGroup,decisions:GuidedDecision[],decision:GuidedDecision):GuidedDecision[]{
  if(decision.groupId!==group.id||!decision.reason.trim()) return decisions;
  if(decision.all) return [...decisions.filter(d=>d.groupId!==group.id),decision];
  if(!group.occurrences.some(o=>o.id===decision.occurrenceId)) return decisions;
  const previous=decisions.filter(d=>!(d.groupId===group.id&&d.occurrenceId===decision.occurrenceId));
  if(exceptionCount(group,previous)>=group.missingCount) return decisions;
  return [...previous,decision];
}
/** Only the exact raw text run provided by the current server plan can change.
 * HTML characters entered in the plain editor are escaped, never injected. */
export function replaceGuidedPassage(value:string,passage:GuidedPassage,edited:string,html:boolean):string|null {
  if(!Number.isSafeInteger(passage.start)||!Number.isSafeInteger(passage.end)||passage.start<0||
    passage.end<=passage.start||passage.end>value.length||value.slice(passage.start,passage.end)!==passage.text) return null;
  const replacement=html?edited.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"):edited;
  return value.slice(0,passage.start)+replacement+value.slice(passage.end);
}


/** Review is organized by deficit groups, not by the number of source hits.
 * The server still owns the count and validates each scoped decision. */
export function guideSummary(plan:GuidedPlan|undefined,decisions:GuidedDecision[]){
  const groups=(plan?.groups??[]).map(group=>{
    const accepted=exceptionCount(group,decisions);
    return {group,accepted,remaining:Math.max(0,group.missingCount-accepted)};
  });
  return {groups,missing:groups.reduce((n,g)=>n+g.group.missingCount,0),
    accepted:groups.reduce((n,g)=>n+g.accepted,0),
    remaining:groups.reduce((n,g)=>n+g.remaining,0),
    openGroups:groups.filter(g=>g.remaining>0).length};
}
export function allGroupDecisions(plan:GuidedPlan,decisions:GuidedDecision[],reason:string):GuidedDecision[]{
  if(!reason.trim()||reason.trim().length>500)return decisions;
  // Preserve previous individually accepted explanations for completed groups.
  return guideSummary(plan,decisions).groups.reduce((next,{group,remaining})=>remaining>0?
    changeDecision(group,next,{groupId:group.id,all:true,reason:reason.trim()}):next,decisions);
}
export function nextOpenGroup(plan:GuidedPlan,decisions:GuidedDecision[],after:string):string|null{
  const open=guideSummary(plan,decisions).groups.filter(g=>g.remaining>0);
  const position=plan.groups.findIndex(g=>g.id===after);
  return open.find(g=>plan.groups.indexOf(g.group)>position)?.group.id??open[0]?.group.id??null;
}
export function guidePacket(snapshot:string,decisions:GuidedDecision[]):GuidedExceptions|undefined{
  return decisions.length?{snapshot,decisions}:undefined;
}
export type GuideCheckState='checking'|'failed'|null;
export function guideApprovalStatus({dirty,checkState,confirmed,errors,remaining,openGroups}:{
  dirty:boolean;checkState:GuideCheckState;confirmed:boolean;errors:number|null;remaining:number;openGroups:number;
}){
  if(dirty)return {kind:'unsaved' as const,hardErrors:0};
  if(checkState==='checking')return {kind:'checking' as const,hardErrors:0};
  if(checkState==='failed')return {kind:'failed' as const,hardErrors:0};
  if(!confirmed)return {kind:'unverified' as const,hardErrors:0};
  // Every remaining eligible group is one backend error, not N occurrences.
  // Never deem a candidate ready merely because the UI's deficit reached zero.
  const hardErrors=Math.max(0,(errors??0)-openGroups);
  if(remaining>0)return {kind:'remaining' as const,hardErrors};
  if(errors!==null&&errors>0)return {kind:'technical' as const,hardErrors:errors};
  if(errors===0)return {kind:'ready' as const,hardErrors:0};
  return {kind:'unchecked' as const,hardErrors:0};
}
export function guidedStatusText(status:ReturnType<typeof guideApprovalStatus>,remaining:number,it:boolean){
  switch(status.kind){
    case 'unsaved':return it?'Salva o annulla la modifica del passaggio.':'Save or cancel the passage edit.';
    case 'checking':return it?'Verifica automatica in corso…':'Automatically checking…';
    case 'failed':return it?'Controllo non riuscito. Riprova o ricarica le regole prima di approvare.':'Check failed. Retry or reload rules before approval.';
    case 'unverified':return it?'Le decisioni devono ancora essere verificate dal backend.':'Decisions have not been verified by the backend.';
    case 'remaining':return it?`${remaining} mancanze terminologiche ancora da gestire.${status.hardErrors?' Altri errori non derogabili: '+status.hardErrors+'.':''}`:`${remaining} glossary deficits still to review.${status.hardErrors?' Other blocking errors: '+status.hardErrors+'.':''}`;
    case 'technical':return it?`${status.hardErrors===1?"Resta 1 errore non derogabile.":"Restano "+status.hardErrors+" errori non derogabili."} Correggi il testo secondo i dettagli della validazione.`:`${status.hardErrors} non-waivable errors remain. Correct the text using the validation details.`;
    case 'ready':return it?'Traduzione pronta per l’approvazione. Nessuna pubblicazione automatica.':'Translation ready for approval. Nothing is published automatically.';
    default:return it?'Il backend verificherà il testo prima dell’approvazione.':'The backend will check the text before approval.';
  }
}

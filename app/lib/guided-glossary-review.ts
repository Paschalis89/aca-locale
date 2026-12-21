export type GuidedOccurrence={id:string;sourceTerm:string;before:string;match:string;after:string;suggestedPassageId:string};
export type GuidedPassage={id:string;start:number;end:number;text:string};
export type GuidedGroup={id:string;terms:string[];expectedCount:number;actualCount:number;missingCount:number;occurrences:GuidedOccurrence[]};
export type GuidedPlan={snapshot:string;passages:GuidedPassage[];groups:GuidedGroup[]};
export type GuidedDecision={groupId:string;reason:string;all?:true;occurrenceId?:string;targetPassageId?:string};
export type GuidedExceptions={snapshot:string;decisions:GuidedDecision[]};

export function exceptionCount(group:GuidedGroup,decisions:GuidedDecision[]){
  const matching=decisions.filter(d=>d.groupId===group.id);
  return matching.some(d=>d.all)?group.missingCount:matching.length;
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

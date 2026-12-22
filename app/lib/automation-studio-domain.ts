export type Actor = "MANUAL"|"AUTOMATIC"|"RECONCILED"|"UNKNOWN"|"MIXED";
export type ItemProvenance={approvedAt?:string|null;publishedAt?:string|null;humanReviewedAt?:string|null;publicationActor?:string|null;approvalDecision?:{decision:string;reason:string;createdAt:string}|null;publicationDecision?:{decision:string;updatedAt:string}|null};
export function approvalActor(item:ItemProvenance):Actor|null {
  if(!item.approvedAt)return null;
  if(item.humanReviewedAt)return 'MANUAL';
  return item.approvalDecision?.decision==='APPROVED'&&item.approvalDecision.reason==='STRICT_VALIDATION_PASSED'?'AUTOMATIC':'UNKNOWN';
}
export function publicationActor(item:ItemProvenance):Actor|null{
  if(!item.publishedAt)return null;
  if(item.publicationActor==='MANUAL'||item.publicationActor==='AUTOMATIC'||item.publicationActor==='RECONCILED')return item.publicationActor;
  if(item.publicationDecision?.decision==='PUBLISHED')return 'AUTOMATIC';
  if(item.publicationDecision?.decision==='RECONCILED')return 'RECONCILED';
  return 'UNKNOWN';
}
export function intervalHours(value:string):number|null{
  if(!/^\d{1,3}h$/.test(value))return null;
  const n=Number(value.slice(0,-1));
  return Number.isInteger(n)&&n>=1&&n<=168?n:null;
}
export function dayBoundary(day:string,exclusiveEnd=false):string{
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if(!match)throw new Error('Invalid date');
  const date=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]));
  if(date.getFullYear()!==Number(match[1])||date.getMonth()!==Number(match[2])-1||date.getDate()!==Number(match[3]))throw new Error('Invalid date');
  if(exclusiveEnd)date.setDate(date.getDate()+1);
  return date.toISOString();
}

export function themeFieldOrigin(field:{creationOrigin?:string}):'MANUAL'|'AUTOMATIC' {
  return field.creationOrigin==='AUTOMATIC'?'AUTOMATIC':'MANUAL';
}
export function themeDraftOrigin(fields:{creationOrigin?:string}[]):'MANUAL'|'AUTOMATIC'|'MIXED' {
  const count=fields.filter(f=>themeFieldOrigin(f)==='AUTOMATIC').length;
  return count===0?'MANUAL':count===fields.length?'AUTOMATIC':'MIXED';
}

/** A job execution is not a publication. Derive the editorial lifecycle from exact field counts. */
export type JobResourceSummary = {resourceType: string; resourceId: string; title: string | null};
export type JobFieldCounts = Record<string,number>;
export type Lifecycle = "ACTIVE"|"ATTENTION"|"REVIEW"|"PUBLISH"|"PENDING"|"DONE"|"CANCELLED"|"VERIFY";
type JobField = {id:string;status:string;sourceValue:string;field?:{key?:string;resource?:{resourceType?:string;shopifyResourceId?:string;fields?:{sourceValue:string}[]}}};
export function groupJobFields<T extends JobField>(items:T[]) {
  const groups = new Map<string,{resourceId?:string;resourceType?:string;title?:string;items:T[]}>();
  for (const item of items) {
    const resource=item.field?.resource;
    const id=resource?.shopifyResourceId;
    const key=id?JSON.stringify(["resource",id]):JSON.stringify(["item",item.id]);
    const title=resource?.fields?.[0]?.sourceValue?.trim() || (item.field?.key==="title"?item.sourceValue.trim():undefined);
    const group=groups.get(key)??{resourceId:id,resourceType:resource?.resourceType,title,items:[]};
    if(!group.title&&title)group.title=title;
    group.items.push(item);groups.set(key,group);
  }
  return [...groups.entries()].map(([key,group])=>({key,...group}));
}
export function countJobFields(statuses:string[]):JobFieldCounts {
  const counts:JobFieldCounts={};
  for(const status of statuses)counts[status]=(counts[status]??0)+1;
  return counts;
}
const known=new Set(["PENDING","GENERATING","GENERATED","VALIDATED","NEEDS_REVIEW","APPROVED","PUBLISHED","REJECTED","DISCARDED","OBSOLETE","FAILED","VALIDATION_FAILED"]);
export function jobLifecycle(status:string,total:number,counts?:JobFieldCounts) {
  const verified=!!counts&&total>0&&Object.entries(counts).every(([key,v])=>known.has(key)&&Number.isSafeInteger(v)&&v>=0)&&Object.values(counts).reduce((a,b)=>a+b,0)===total;
  const n=(...keys:string[])=>verified?keys.reduce((sum,key)=>sum+(counts?.[key]??0),0):null;
  const review=n("VALIDATED","NEEDS_REVIEW"), approved=n("APPROVED"), published=n("PUBLISHED"), discarded=n("REJECTED","DISCARDED","OBSOLETE"), failed=n("FAILED","VALIDATION_FAILED"), pending=n("PENDING","GENERATING","GENERATED");
  const processed=n("VALIDATED","NEEDS_REVIEW","APPROVED","PUBLISHED","REJECTED","DISCARDED","OBSOLETE","FAILED","VALIDATION_FAILED");
  const state:Lifecycle=["QUEUED","RUNNING","TRANSLATING"].includes(status)?"ACTIVE":
    status==="PUBLISHING"||status==="FAILED"||status==="PARTIAL"||(failed??0)>0?"ATTENTION":
    status==="CANCELLED"?"CANCELLED":!verified?"VERIFY":(review??0)>0?"REVIEW":
    (approved??0)>0?"PUBLISH":(pending??0)>0?"PENDING":
    (published??0)+(discarded??0)===total?"DONE":"VERIFY";
  return {state,verified,review,approved,published,discarded,failed,pending,processed,total};
}
export function matchesJobLifecycle(status:string,summary:ReturnType<typeof jobLifecycle>,filter:string){
  if(filter==="ALL")return true;
  if(filter==="REVIEW")return (summary.review??0)>0;
  if(filter==="PUBLISH")return (summary.approved??0)>0;
  if(filter==="RAW:"+status)return true;
  return summary.state===filter;
}
export function jobCreationOrigin(origin?:string,automationKey?:string|null){
  if(automationKey||origin==="SHOPIFY_CHANGE")return "AUTOMATIC";
  return origin==="MANUAL"?"MANUAL":"UNKNOWN";
}
export function lifecycleLabel(state:Lifecycle,it:boolean){
  return ({ACTIVE:["In esecuzione","In progress"],ATTENTION:["Da verificare","Needs attention"],REVIEW:["Da revisionare","To review"],PUBLISH:["Da pubblicare","Ready to publish"],PENDING:["Da tradurre","To translate"],DONE:["Concluso","Closed"],CANCELLED:["Annullato","Cancelled"],VERIFY:["Stato da verificare","Status unknown"]} as const)[state][it?0:1];
}

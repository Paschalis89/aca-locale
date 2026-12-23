// Only a single paragraph and nonnested, attribute-free inline emphasis are
// repaired locally. Never guess which translated phrase should be formatted.
export type RepairRange={start:number;end:number};
export type RepairSpan={open:string;close:string;phrase:string};
export type RepairPlan={outerOpen:string;outerClose:string;spans:RepairSpan[]};
export function htmlRepairPlan(source:string,target:string):RepairPlan|null {
  if(!target.trim()||/[<>]/.test(target)||source.length>25000||target.length>25000)return null;
  const trimmed=source.trim(), outer=trimmed.match(/^(<p>)([\s\S]*)(<\/p>)$/i);
  const body=outer?outer[2]:trimmed;
  const spans:RepairSpan[]=[];
  const plain=body.replace(/(<(strong|b|em|i|u|s)>)([^<>]+)(<\/\2>)/gi,(_all,open,_tag,phrase,close)=>{
    spans.push({open,close,phrase});return phrase;
  });
  if(/[<>]/.test(plain)||(!outer&&!spans.length)||spans.length>20)return null;
  return {outerOpen:outer?.[1]??'',outerClose:outer?.[3]??'',spans};
}
export function initialRepairRanges(plan:RepairPlan,target:string):(RepairRange|null)[] {
  return plan.spans.map(({phrase})=>{
    const start=target.indexOf(phrase),end=start+phrase.length;
    return start>=0&&target.indexOf(phrase,start+1)===-1&&!/[\p{L}\p{N}]/u.test(target[start-1]??'')&&!/[\p{L}\p{N}]/u.test(target[end]??'')?{start,end}:null;
  });
}
export function applyHtmlRepair(plan:RepairPlan,target:string,ranges:(RepairRange|null)[]):string|null {
  if(/[<>]/.test(target)||!target.trim()||ranges.length!==plan.spans.length)return null;
  // Source tag order is deliberate. Do not silently relocate or overlap spans.
  const esc=(t:string)=>t.replace(/&(?!(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);)/gi,'&amp;');
  let offset=0,result=plan.outerOpen;
  for(let i=0;i<ranges.length;i++){
    const r=ranges[i],span=plan.spans[i];
    if(!r||!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<offset||r.end<=r.start||r.end>target.length||!target.slice(r.start,r.end).trim())return null;
    result+=esc(target.slice(offset,r.start))+span.open+esc(target.slice(r.start,r.end))+span.close;
    offset=r.end;
  }
  return result+esc(target.slice(offset))+plan.outerClose;
}

// Capture offsets before focus moves to an action button. Offsets distinguish
// repeated phrases; the text input fallback requires an exact unique phrase.
export function captureRepairRange(target:string,start:number,end:number):RepairRange|null {
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>target.length||end<=start||!target.slice(start,end).trim())return null;
  return {start,end};
}
export function findRepairPhrase(target:string,phrase:string):RepairRange|null {
  if(!phrase.trim())return null;
  const start=target.indexOf(phrase);
  return start>=0&&target.indexOf(phrase,start+1)===-1?captureRepairRange(target,start,start+phrase.length):null;
}
export function assignRepairRange(target:string,ranges:(RepairRange|null)[],index:number,candidate:RepairRange|null):(RepairRange|null)[]|null {
  if(!candidate||!captureRepairRange(target,candidate.start,candidate.end)||!Number.isInteger(index)||index<0||index>=ranges.length)return null;
  if(ranges.some((r,i)=>r&&i!==index&&(i<index?r.end>candidate.start:r.start<candidate.end)))return null;
  return ranges.map((r,i)=>i===index?candidate:r);
}

export type ReviewGlossaryMark={id:string;sourceTerm:string;sourceForms:string[];targetForms:string[];caseSensitive:boolean;ruleType:string;mode:string};
export type ReviewTextSpan={start:number;end:number;text:string;kind:"protected"|"source"|"allowed"|"context"|"forbidden";rule?:ReviewGlossaryMark};
const tokenPattern=/\{\{[^{}\r\n]+\}\}|\{%[^{}\r\n]+%\}|%\{[^{}\r\n]+\}|\$\{[^{}\r\n]+\}|(?<![%$\{])\{[\w.-]+\}|%(?:\d+\$)?[sdifouxXeEgGc]/gu;
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function hits(value:string,term:string,caseSensitive:boolean){
  if(!term)return [];
  return [...value.matchAll(new RegExp("(?<![\\p{L}\\p{N}_])"+escape(term)+"(?![\\p{L}\\p{N}_])",caseSensitive?"gu":"giu"))].map(m=>({start:m.index!,end:m.index!+m[0].length,text:m[0]}));
}
export function reviewTextSpans(value:string,marks:ReviewGlossaryMark[],side:"source"|"target"):ReviewTextSpan[]{
  const spans:ReviewTextSpan[]=[...value.matchAll(tokenPattern)].map(m=>({start:m.index!,end:m.index!+m[0].length,text:m[0],kind:"protected"}));
  for(const rule of marks) {
    const forms=side==="source"?rule.sourceForms:rule.targetForms;
    const kind=rule.ruleType==="DO_NOT_TRANSLATE"?"protected":side==="source"?"source":rule.ruleType==="FORBIDDEN_TRANSLATION"?"forbidden":rule.mode==="EXACT"?"allowed":"context";
    for(const form of forms)for(const hit of hits(value,form,rule.caseSensitive))spans.push({...hit,kind,rule});
  }
  const priority={protected:4,forbidden:3,context:2,source:1,allowed:1};
  const selected:ReviewTextSpan[]=[];
  for(const span of spans.sort((a,b)=>priority[b.kind]-priority[a.kind]||(b.end-b.start)-(a.end-a.start)||a.start-b.start))
    if(!selected.some(s=>s.start<span.end&&span.start<s.end))selected.push(span);
  return selected.sort((a,b)=>a.start-b.start);
}
// Existing required variables and protected terms must survive editing.
// Invalid/missing generated tokens remain repairable; the backend still validates on approval.
export function protectedEditAllowed(source:string,current:string,next:string,marks:ReviewGlossaryMark[]):boolean {
  const count=(v:string,t:string,cs:boolean)=>hits(v,t,cs).length;
  const tokens=(v:string)=>[...v.matchAll(tokenPattern)].map(m=>m[0]);
  const old=tokens(current),fresh=tokens(next),required=tokens(source);
  for(const token of new Set(required)){
    if(fresh.filter(t=>t===token).length<Math.min(required.filter(t=>t===token).length,old.filter(t=>t===token).length))return false;
  }
  for(const rule of marks.filter(r=>r.ruleType==="DO_NOT_TRANSLATE"))for(const term of rule.sourceForms){
    if(count(next,term,rule.caseSensitive)<Math.min(count(source,term,rule.caseSensitive),count(current,term,rule.caseSensitive)))return false;
  }
  return true;
}

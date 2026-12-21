import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { analyzeGlossaryText, glossaryAllowedTargets, glossaryRequirementKey, glossaryTextRuns, glossaryVisibleText, glossaryReviewBlocks, glossaryTermSpans } from '../glossary/glossary-rule.utils.js';
import type { TranslationValidationInput, TranslationValidationIssue, TranslationValidationResult } from './translation-validation.types.js';

type Passage = { id:string; start:number; end:number; text:string };
type Occurrence = { id:string; sourceTerm:string; before:string; match:string; after:string; suggestedPassageId:string|null; relatedPassageIds:string[] };
type Group = { id:string; policyKey:string; terms:string[]; matchingPassageIds:string[]; expectedCount:number; actualCount:number; missingCount:number; occurrences:Occurrence[] };
export type GuidedPlan = { snapshot:string; contentFingerprint:string; passages:Passage[]; groups:Group[] };
export type GuidedResult = TranslationValidationResult & { guidance?:GuidedPlan };

const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const maxText=250_000;
const maxPassages=2000;
const maxOccurrences=2000;
function malformed():never { throw new BadRequestException('Invalid manual glossary exceptions.'); }
function stale():never { throw new ConflictException('Glossary review changed. Check the current text and confirm the exceptions again.'); }

// One plan per exact candidate, source, resource revision and active rules.
// No offsets from a visible projection are used to modify raw HTML.
function planFor(input: TranslationValidationInput, result: TranslationValidationResult, scope:string, identity:string):GuidedPlan|undefined {
  const relevant=result.issues.filter(i=>i.code==='GLOSSARY_REQUIRED_TERM_MISSING'&&i.severity==='ERROR'&&i.guidedKey);
  if (!relevant.length || input.sourceValue.length>maxText || input.translatedValue.length>maxText) return;
  const contentFingerprint=digest([identity,result.version,input.sourceLocale,input.targetLocale,input.contentType,input.sourceValue,input.translatedValue,
    [...(input.glossaryRules??[])].sort((a,b)=>a.id.localeCompare(b.id))]);
  const snapshot=digest([scope,contentFingerprint]);
  const passages:Passage[]=[];
  for(const run of glossaryTextRuns(input.translatedValue)){
    for(let offset=0;offset<run.text.length;){
      let end=Math.min(offset+1200,run.text.length);
      if(end<run.text.length){
        const space=run.text.lastIndexOf(' ',end);
        if(space>offset+600) end=space+1;
        if(/[\ud800-\udbff]/.test(run.text[end-1])) end--;
      }
      const text=run.text.slice(offset,end);
      if(text.trim()) passages.push({id:String(passages.length),start:run.start+offset,end:run.start+end,text});
      offset=end;
      if(passages.length>maxPassages) return;
    }
  }
  if(!passages.length) return;
  const visible=glossaryVisibleText(input.sourceValue);
  const sourceBlocks=glossaryReviewBlocks(input.sourceValue);
  const targetBlocks=glossaryReviewBlocks(input.translatedValue);
  const matchingStructure=sourceBlocks.signature.length>0&&sourceBlocks.signature.length<=4000&&
    sourceBlocks.signature.length===targetBlocks.signature.length&&
    sourceBlocks.signature.every((tag,index)=>tag===targetBlocks.signature[index]);
  const hits=analyzeGlossaryText(input.glossaryRules??[],visible,input.targetLocale).selected;
  const groups:Group[]=[];
  let total=0,hintBudget=80_000;
  for(const issue of relevant){
    const members=hits.filter(hit=>glossaryRequirementKey(hit.rule,glossaryAllowedTargets(hit.rule,hit.text))===issue.guidedKey &&
      hit.rule.ruleType!=='FORBIDDEN_TRANSLATION');
    // Never waive a mixed protected/preferred group, conflict, or a stale
    // structure. The deterministic count is the authority, not a heuristic.
    if(!members.length||members.some(h=>h.rule.ruleType!=='PREFERRED_TRANSLATION')||
      members.length!==issue.expectedCount||!Number.isSafeInteger(issue.missingCount)||!issue.missingCount||
      !Number.isSafeInteger(issue.actualCount)||!issue.expected) continue;
    total+=members.length;
    if(total>maxOccurrences) return;
    const id=digest([snapshot,issue.guidedKey]);
    const rule=members[0].rule;
    const matchingPassageIds=hintBudget>=passages.length?passages.filter(p=>glossaryTermSpans(p.text,issue.expected!,rule.caseSensitive,rule.linguisticProfile?.feature==='HYPHENATED_COMPOUND').length>0).map(p=>p.id):[];
    hintBudget-=passages.length;
    const matchingIds=new Set(matchingPassageIds);
    const occurrences=members.map((hit,index)=>{
      const left=Math.max(0,visible.lastIndexOf('\0',hit.start-1)+1,hit.start-180);
      const next=visible.indexOf('\0',hit.end);
      const right=Math.min(next<0?visible.length:next,hit.end+180);
      // Only offer a structural cue when the complete block sequence agrees.
      // No proportional offset through unrelated HTML/text.
      const blockIndex=matchingStructure?sourceBlocks.blocks.findIndex(b=>b.visibleStart<=hit.start&&hit.end<=b.visibleEnd):-1;
      const block=blockIndex>=0?targetBlocks.blocks[blockIndex]:undefined;
      const related=block?passages.filter(p=>p.start>=block.rawStart&&p.end<=block.rawEnd):[];
      const suggested=related.find(p=>matchingIds.has(p.id))??related[0];
      return {id:String(index),sourceTerm:hit.rule.sourceTerm,before:visible.slice(left,hit.start),match:hit.text,
        after:visible.slice(hit.end,right),suggestedPassageId:suggested?.id??null,relatedPassageIds:related.map(p=>p.id)};
    });
    groups.push({id,policyKey:digest([contentFingerprint,issue.guidedKey]),terms:issue.expected,matchingPassageIds,expectedCount:members.length,actualCount:issue.actualCount!,missingCount:issue.missingCount,occurrences});
  }
  return groups.length?{snapshot,contentFingerprint,passages,groups}:undefined;
}

type Decision = {groupId:string;reason:string;all?:true;occurrenceId?:string;targetPassageId?:string};
function parse(raw:unknown):{snapshot:string;decisions:Decision[]}|undefined {
  if(raw===undefined) return;
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) malformed();
  const obj=raw as Record<string,unknown>;
  if(typeof obj.snapshot!=='string'||!/^[a-f0-9]{64}$/.test(obj.snapshot)||!Array.isArray(obj.decisions)||
    obj.decisions.length<1||obj.decisions.length>maxOccurrences||Object.keys(obj).some(k=>!['snapshot','decisions'].includes(k))) malformed();
  const decisions=obj.decisions.map((row):Decision=>{
    if(!row||typeof row!=='object'||Array.isArray(row)) malformed();
    const d=row as Record<string,unknown>;
    if(typeof d.groupId!=='string'||!/^[a-f0-9]{64}$/.test(d.groupId)||typeof d.reason!=='string'||!d.reason.trim()||d.reason.length>500||
      Object.keys(d).some(k=>!['groupId','reason','all','occurrenceId','targetPassageId'].includes(k))) malformed();
    const reason=d.reason.trim();
    if(d.all===true){
      if(d.occurrenceId!==undefined||d.targetPassageId!==undefined) malformed();
      return {groupId:d.groupId,reason,all:true};
    }
    if(d.all!==undefined||typeof d.occurrenceId!=='string'||typeof d.targetPassageId!=='string'||
      !/^\d{1,5}$/.test(d.occurrenceId)||!/^\d{1,5}$/.test(d.targetPassageId)) malformed();
    return {groupId:d.groupId,reason,occurrenceId:d.occurrenceId,targetPassageId:d.targetPassageId};
  });
  return {snapshot:obj.snapshot,decisions};
}

/** Invoked ONLY by authenticated manual review endpoints, never by workers,
 * automatic approval, or provider processing. Revalidate before application. */
export function guidedGlossaryReview(input:TranslationValidationInput,result:TranslationValidationResult,scope:string,raw:unknown,reviewerId?:string,identity=scope):GuidedResult {
  const requested=parse(raw);
  const guidance=planFor(input,result,scope,identity);
  if(!requested) return guidance?{...result,guidance}:result;
  if(!guidance||requested.snapshot!==guidance.snapshot) stale();
  const chosen=new Map<string,Decision[]>();
  for(const d of requested.decisions){
    const group=guidance.groups.find(g=>g.id===d.groupId);
    if(!group) stale();
    const list=chosen.get(group.id)??[];
    if(d.all?list.length>0:list.some(x=>x.all||x.occurrenceId===d.occurrenceId)) malformed();
    if(!d.all&&(!group.occurrences.some(o=>o.id===d.occurrenceId)||!guidance.passages.some(p=>p.id===d.targetPassageId))) malformed();
    list.push(d);
    if(list.length>group.missingCount) malformed();
    chosen.set(group.id,list);
  }
  const issues:TranslationValidationIssue[]=[];
  for(const issue of result.issues){
    const group=issue.code==='GLOSSARY_REQUIRED_TERM_MISSING'&&issue.guidedKey?guidance.groups.find(g=>g.id===digest([guidance.snapshot,issue.guidedKey])):undefined;
    const selected=group&&chosen.get(group.id);
    if(!group||!selected){issues.push(issue);continue;}
    const count=selected[0].all?group.missingCount:selected.length;
    const remaining=group.missingCount-count;
    const audit=selected.map(d=>{
      if(d.all) return {reason:d.reason,all:true as const};
      const occurrence=group.occurrences.find(o=>o.id===d.occurrenceId)!;
      const passage=guidance.passages.find(p=>p.id===d.targetPassageId)!;
      return {reason:d.reason,occurrenceId:d.occurrenceId,sourceTerm:occurrence.sourceTerm,
        sourceContext:(occurrence.before+occurrence.match+occurrence.after).slice(0,500),targetContext:passage.text.slice(0,500)};
    });
    const details={snapshot:guidance.snapshot,groupId:group.id,contentFingerprint:guidance.contentFingerprint,policyKey:group.policyKey,count,reviewerId:reviewerId??null,decisions:audit};
    issues.push({...issue,code:'GLOSSARY_MANUAL_EXCEPTION',severity:'WARNING',
      message:'Manually accepted '+count+' glossary occurrence(s); original deficit '+group.missingCount+'.',
      remainingCount:remaining,manualException:details});
    if(remaining) issues.push({...issue,remainingCount:remaining,message:issue.message+' Manual exceptions: '+count+'; remaining: '+remaining+'.'});
  }
  const errorCount=issues.filter(i=>i.severity==='ERROR').length;
  return {...result,passed:errorCount===0,errorCount,warningCount:issues.length-errorCount,issues,guidance};
}

export function hasSavedGlossaryExceptions(issues:unknown):boolean {
  return Array.isArray(issues)&&issues.some(i=>i&&i.code==='GLOSSARY_MANUAL_EXCEPTION');
}

/** Publish preparation may trust ONLY the exceptions stored by the successful
 * manual approval, including the exact resource, value and rule fingerprint.
 * A new glossary revision or candidate can never inherit old exceptions. */
export function verifySavedGlossaryExceptions(input:TranslationValidationInput,result:TranslationValidationResult,identity:string,saved:unknown):TranslationValidationResult {
  if(!hasSavedGlossaryExceptions(saved)) return result;
  const audit=(saved as TranslationValidationIssue[]).filter(i=>i?.code==='GLOSSARY_MANUAL_EXCEPTION');
  const current=planFor(input,result,'publication',identity);
  if(!current||audit.length===0) stale();
  const byKey=new Map<string,TranslationValidationIssue>();
  for(const entry of audit){
    const exception=entry.manualException;
    if(!exception||exception.contentFingerprint!==current.contentFingerprint||byKey.has(exception.policyKey)||
      entry.severity!=='WARNING'||!Array.isArray(exception.decisions)||!exception.decisions.length||
      exception.decisions.some(d=>typeof d.reason!=='string'||!d.reason.trim())) stale();
    const group=current.groups.find(g=>g.policyKey===exception.policyKey);
    if(!group||exception.count!==group.missingCount||
      !(exception.decisions.length===1&&exception.decisions[0].all===true||exception.decisions.length===group.missingCount&&exception.decisions.every(d=>!d.all))) stale();
    byKey.set(exception.policyKey,entry);
  }
  const issues=result.issues.map(issue=>{
    if(issue.code!=='GLOSSARY_REQUIRED_TERM_MISSING'||!issue.guidedKey) return issue;
    return byKey.get(digest([current.contentFingerprint,issue.guidedKey]))??issue;
  });
  const errors=issues.filter(i=>i.severity==='ERROR').length;
  return {...result,issues,errorCount:errors,warningCount:issues.length-errors,passed:errors===0};
}

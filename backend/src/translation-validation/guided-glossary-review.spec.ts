import { BadRequestException, ConflictException } from '@nestjs/common';
import { TranslationValidatorService } from './translation-validator.service.js';
import { guidedGlossaryReview, verifySavedGlossaryExceptions } from './guided-glossary-review.js';
import type { TranslationValidationInput } from './translation-validation.types.js';

const validator=new TranslationValidatorService();
const rule={id:'place',glossaryId:'g',glossaryName:'Master',sourceTerm:'Vietri',targetTerm:'Vietri sul Mare, Italy',targetLocale:'en',ruleType:'PREFERRED_TRANSLATION' as const,caseSensitive:false,notes:null};
const base:TranslationValidationInput={sourceValue:'<p>Vietri e <strong>Vietri</strong> e Vietri.</p>',translatedValue:'<p>Vietri sul Mare, Italy and <strong>Vietri sul Mare ceramics</strong> and Vietri ceramics.</p>',sourceLocale:'it',targetLocale:'en',contentType:'HTML',glossaryRules:[rule],includeGuidance:true};
const scope='shop/item/revision/actor',identity='shop/item';
const check=(input=base,packet?:unknown,s=scope)=>guidedGlossaryReview(input,validator.validate(input),s,packet,'reviewer-1',identity);
function plan(input=base){return check(input).guidance!;}
function packet(input=base,all=true){const p=plan(input),g=p.groups[0];return {snapshot:p.snapshot,decisions:all?[{groupId:g.id,all:true,reason:'Denominazione artistica'}]:[{groupId:g.id,occurrenceId:g.occurrences[1].id,targetPassageId:p.passages[1].id,reason:'Contesto'}]};}

describe('12R guided glossary review and scoped exceptions',()=>{
  it('lists every source occurrence and literal target passage, labels global deficit truthfully',()=>{
    const r=check(), g=r.guidance!.groups[0];
    expect(r.passed).toBe(false);expect(g).toMatchObject({expectedCount:3,actualCount:1,missingCount:2});
    expect(g.occurrences.map(o=>o.match)).toEqual(['Vietri','Vietri','Vietri']);
    for(const p of r.guidance!.passages){expect(base.translatedValue.slice(p.start,p.end)).toBe(p.text);expect(p.text).not.toContain('<');}
  });
  it('partial exception preserves remaining blocking error and audit',()=>{
    const r=check(base,packet(base,false));
    expect(r.passed).toBe(false);
    expect(r.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_REQUIRED_TERM_MISSING',remainingCount:1,severity:'ERROR'}));
    expect(r.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_MANUAL_EXCEPTION',severity:'WARNING',manualException:expect.objectContaining({count:1,reviewerId:'reviewer-1',decisions:[expect.objectContaining({reason:'Contesto',sourceTerm:'Vietri',targetContext:expect.any(String)})]})}));
  });
  it('all exceptions only downgrade eligible missing-term errors, never automatic validation',()=>{
    const r=check(base,packet());expect(r.passed).toBe(true);
    expect(r.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_MANUAL_EXCEPTION',severity:'WARNING',manualException:expect.objectContaining({count:2})}));
    expect(validator.validate({...base,includeGuidance:false}).passed).toBe(false);
  });
  it('rejects stale candidates, changed rules, resource revision or reviewer',()=>{
    const p=packet();
    for(const input of [{...base,translatedValue:base.translatedValue+' '},{...base,sourceValue:base.sourceValue+' '},{...base,glossaryRules:[{...rule,notes:'Revised'}]}]){
      expect(()=>check(input,p)).toThrow(ConflictException);
    }
    expect(()=>check(base,p,scope+'/another')).toThrow(ConflictException);
  });
  it('rejects forged group, duplicate decisions, count above deficit and empty reasons',()=>{
    const p=plan(),g=p.groups[0];
    const d={groupId:g.id,occurrenceId:g.occurrences[0].id,targetPassageId:p.passages[0].id,reason:'Reviewed'};
    for(const decisions of [[d,d],[{...d,reason:' '}],[{...d,groupId:'f'.repeat(64)}],[{...d,targetPassageId:'99999'}],g.occurrences.map(o=>({...d,occurrenceId:o.id}))]){
      expect(()=>check(base,{snapshot:p.snapshot,decisions})).toThrow();
    }
  });
  it('cannot waive malformed HTML, forbidden terms, protected terms, URLs or placeholders',()=>{
    const input={...base,sourceValue:'<p>Vietri, ACA, forbidden {{name}} https://example.com/a</p>',
      translatedValue:'<p>Vietri with banned {{other}} https://example.com/b</div>',
      glossaryRules:[rule,{...rule,id:'protected',sourceTerm:'ACA',targetLocale:'*',targetTerm:null,ruleType:'DO_NOT_TRANSLATE' as const},
        {...rule,id:'forbidden',sourceTerm:'forbidden',targetTerm:'banned',ruleType:'FORBIDDEN_TRANSLATION' as const}]};
    const r=check(input,packet(input));
    expect(r.passed).toBe(false);
    for(const code of ['GLOSSARY_PROTECTED_TERM_CHANGED','GLOSSARY_FORBIDDEN_TERM_USED','URL_MISMATCH','LIQUID_TOKEN_MISMATCH','HTML_UNBALANCED_TAGS'])expect(r.issues).toContainEqual(expect.objectContaining({code,severity:'ERROR'}));
  });
  it('does not expose a mixed mandatory/protected group as eligible',()=>{
    const input={...base,sourceValue:'Vietri e Vietri sul Mare, Italy',translatedValue:'Missing place',contentType:'TEXT',glossaryRules:[rule,{...rule,id:'long',sourceTerm:'Vietri sul Mare, Italy',targetTerm:null,ruleType:'DO_NOT_TRANSLATE' as const}]};
    const r=check(input);expect(r.guidance).toBeUndefined();expect(r.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_PROTECTED_TERM_CHANGED'}));
  });
  it('reuses only approvals stored for identical identity, value and active glossary at publication',()=>{
    const approved=check(base,packet());
    expect(verifySavedGlossaryExceptions(base,validator.validate(base),identity,approved.issues).passed).toBe(true);
    expect(()=>verifySavedGlossaryExceptions(base,validator.validate(base),'other',approved.issues)).toThrow(ConflictException);
    const changed={...base,glossaryRules:[{...rule,notes:'Updated'}]};
    expect(()=>verifySavedGlossaryExceptions(changed,validator.validate(changed),identity,approved.issues)).toThrow(ConflictException);
    const edited={...base,translatedValue:base.translatedValue+' '};
    expect(()=>verifySavedGlossaryExceptions(edited,validator.validate(edited),identity,approved.issues)).toThrow(ConflictException);
  });
});

describe('12S smart glossary review',()=>{
  const workshops={...rule,id:'workshop',sourceTerm:'botteghe',targetTerm:'workshop'};
  it('uses equal HTML block structure rather than global text offsets; no false fallback',()=>{
    const input={...base,sourceValue:'<p>Vietri.</p><p>Altra informazione non pertinente.</p>',
      translatedValue:'<p>Vietri ceramics.</p><p>'+('Other content '.repeat(60))+'</p>'};
    const p=plan(input),occurrence=p.groups[0].occurrences[0];
    const suggested=p.passages.find(p=>p.id===occurrence.suggestedPassageId);
    expect(suggested?.text).toBe('Vietri ceramics.');
    expect(occurrence.relatedPassageIds).toEqual([suggested?.id]);
    const different={...input,translatedValue:'<h2>Unrelated title</h2><p>Vietri ceramics.</p>'};
    const other=plan(different).groups[0].occurrences[0];
    expect(other.suggestedPassageId).toBeNull();
    expect(other.relatedPassageIds).toEqual([]);
  });
  it('finds literal matching passages independently of source alignment',()=>{
    const p=plan(base);
    expect(p.groups[0].matchingPassageIds.map(id=>p.passages.find(p=>p.id===id)?.text)).toEqual(['Vietri sul Mare, Italy and ']);
    const plain=plan({...base,sourceValue:'Vietri e Vietri',translatedValue:'Vietri sul Mare, Italy',contentType:'TEXT'});
    expect(plain.groups[0].occurrences[0].suggestedPassageId).toBeNull();
    expect(plain.groups[0].matchingPassageIds).toEqual(['0']);
  });
  it('accepts 13 Vietri deficits, leaves 2 workshop deficits, and then passes exact reviewed value',()=>{
    const input={...base,sourceValue:'<p>'+Array(18).fill('Vietri').join(' ')+' '+Array(9).fill('botteghe').join(' ')+'</p>',
      translatedValue:'<p>'+Array(5).fill('Vietri sul Mare, Italy').join(' ')+' '+Array(7).fill('workshop').join(' ')+' Vietri ceramics and studios</p>',glossaryRules:[rule,workshops]};
    const p=plan(input),vietri=p.groups.find(g=>g.terms.includes(rule.targetTerm))!,workshop=p.groups.find(g=>g.terms.includes(workshops.targetTerm))!;
    expect([vietri.missingCount,workshop.missingCount]).toEqual([13,2]);
    const first={groupId:vietri.id,reason:'Geographic naming in context',all:true};
    const partial=check(input,{snapshot:p.snapshot,decisions:[first]});
    expect(partial.passed).toBe(false);expect(partial.errorCount).toBe(1);
    expect(partial.guidance?.snapshot).toBe(p.snapshot);
    const all=check(input,{snapshot:p.snapshot,decisions:[first,{groupId:workshop.id,reason:'Plural and context',all:true}]});
    expect(all.passed).toBe(true);expect(all.errorCount).toBe(0);
    expect(all.issues.filter(i=>i.code==='GLOSSARY_MANUAL_EXCEPTION').map(i=>i.manualException?.count).sort((a,b)=>(a??0)-(b??0))).toEqual([2,13]);
    expect(verifySavedGlossaryExceptions(input,validator.validate(input),identity,all.issues).passed).toBe(true);
    expect(validator.validate(input).passed).toBe(false);
  });
});

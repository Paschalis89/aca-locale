import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { readContextReview, contextualReviewSummary } from '../../app/lib/contextual-review.ts';
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === '../glossary/glossary-rule.utils.js' && context.parentURL?.endsWith('/contextual-review.ts') ? '../glossary/glossary-rule.utils.ts' : specifier, context);
} });
const { buildContextOccurrences, assessContext, contextIssues, isReviewableValidation, checkCorrection, MAX_CONTEXT_OCCURRENCES } = await import('../../backend/src/translation-review/contextual-review.ts');
hook.deregister();
const rule = { id:'cer', glossaryId:'g', glossaryName:'Master', sourceTerm:'ceramica', targetLocale:'en', targetTerm:'ceramics', ruleType:'PREFERRED_TRANSLATION', caseSensitive:false, notes:null, linguisticProfile:{ category:'TERM',mode:'CONTEXTUAL',feature:'INFLECTION',sourceVariants:[],targetVariants:['ceramic'] } };
const plan = (source='Ciotola in ceramica', rules=[rule]) => buildContextOccurrences({sourceValue:source,translatedValue:'',targetLocale:'en',sourceLocale:'it',provider:'ANTHROPIC',model:'test',glossaryRules:rules});
const row = (id='g1', form='ceramic', verdict='COMPLIANT') => ({id, sourceRole:'NOUN',targetRole:'ADJECTIVE',targetForm:form,verdict,explanation:'Forma attributiva.'});
test('contextual noun/adjective variants are checked per occurrence and always retain human review',()=>{
 const p=plan('Ceramica e ciotola in ceramica');
 const report=assessContext(p,[{...row('g1','ceramics'),targetRole:'NOUN'},row('g2')],'Ceramics and ceramic bowl');
 assert.equal(report.totalOccurrences,2); assert.equal(report.complete,true);
 assert.ok(report.rows.every(r=>r.verdict==='COMPLIANT')); assert.equal(report.requiresHumanReview,true);
 assert.equal(assessContext(plan(),[row('g1','ceramics','CONTEXT_MISMATCH')],'Ceramics bowl').rows[0].verdict,'CONTEXT_MISMATCH');
});
test('longest source phrase wins; structural text ignored',()=>{
 const long={...rule,id:'long',sourceTerm:'ceramica artistica',targetTerm:'art ceramics'};
 const p=plan('<a title="ceramica">ceramica artistica</a> {{ ceramica }}',[rule,long]);
 assert.equal(p.total,1); assert.equal(p.occurrences[0].ruleId,'long');
});
test('no hallucinated, unlisted, duplicate, hidden or shared target evidence earns a positive verdict',()=>{
 for (const [raw,translated] of [
  [[row('g1','china')],'China bowl'],
  [[row('g1','ceramic')],'Ceramics bowl'],
  [[row('g1','ceramic')],'<a title="ceramic">bowl</a>'],
  [[row('bad','ceramic')],'Ceramic bowl'],
  [[row('g1'),row('g1')],'Ceramic bowl'],
  [[{...row(),sourceRole:'UNKNOWN'}],'Ceramic bowl'],
 ]) {
   const r=assessContext(plan(),raw,translated);
   assert.notEqual(r.rows[0].verdict,'COMPLIANT');
   assert.ok(contextIssues(r).length);
 }
 const r=assessContext(plan('ceramica e ceramica'),[row('g1'),row('g2')],'Ceramic');
 assert.equal(r.rows[1].verdict,'AMBIGUOUS');
});
test('strict forms cannot be waived, a forbidden form cannot pass',()=>{
 const exact={...rule,linguisticProfile:undefined};
 assert.equal(assessContext(plan('ceramica',[exact]),[row()],'Ceramic bowl').rows[0].verdict,'UNLISTED_FORM');
 const ban={...exact,ruleType:'FORBIDDEN_TRANSLATION',targetTerm:'ceramic'};
 assert.equal(assessContext(plan('ceramica',[ban]),[row()],'Ceramic bowl').rows[0].verdict,'FORBIDDEN');
});
test('language-specific boundary: hand-painted is not part of not-hand-painted',()=>{
 const compound={...rule,sourceTerm:'dipinto a mano',targetTerm:'hand-painted',linguisticProfile:{...rule.linguisticProfile,feature:'HYPHENATED_COMPOUND',targetVariants:['painted by hand']}};
 const p=plan('dipinto a mano',[compound]);
 assert.equal(assessContext(p,[row('g1','hand-painted')],'not-hand-painted').rows[0].verdict,'AMBIGUOUS');
 assert.equal(assessContext(p,[row('g1','painted by hand')],'is painted by hand').rows[0].verdict,'COMPLIANT');
});
test('missing and truncated model coverage fail closed; no-rules review stays possible',()=>{
 const p=plan(Array(MAX_CONTEXT_OCCURRENCES+1).fill('ceramica').join(' '));
 assert.equal(p.occurrences.length,MAX_CONTEXT_OCCURRENCES);
 assert.equal(assessContext(p,[], 'ceramic').complete,false);
 assert.equal(assessContext(plan('no match'),[],'No match').requiresHumanReview,false);
 assert.equal(assessContext(plan('no match'),undefined,'No match').complete,false);
});
const validation=(...issues)=>({version:'test',passed:!issues.some(i=>i.severity==='ERROR'),errorCount:issues.filter(i=>i.severity==='ERROR').length,warningCount:issues.filter(i=>i.severity==='WARNING').length,issues});
const issue=(code,severity='ERROR')=>({code,severity,message:code});
test('only lexical errors are eligible, number/HTML/conflict/token failures are not',()=>{
 assert.ok(isReviewableValidation(validation(issue('GLOSSARY_REQUIRED_TERM_MISSING'))));
 for(const code of ['GLOSSARY_RULE_CONFLICT','GLOSSARY_TOKEN_UNRESOLVED','HTML_STRUCTURE_MISMATCH','LIQUID_TOKEN_MISMATCH']) assert.equal(isReviewableValidation(validation(issue(code))),false);
 assert.equal(isReviewableValidation(validation(issue('NUMBER_TOKEN_MISMATCH','WARNING'))),false);
});
test('correction must pass deterministic checks, preserves markup, score remains an estimate',()=>{
 assert.equal(checkCorrection('Ceramics bowl','Ceramic bowl',98,validation()).score,98);
 for (const v of [validation(issue('GLOSSARY_REQUIRED_TERM_MISSING')),validation(issue('NUMBER_TOKEN_MISMATCH','WARNING'))]) assert.equal(checkCorrection('A','B',100,v).state,'BLOCKED');
 assert.equal(checkCorrection('<p class="a">A</p>','<p class="b">B</p>',100,validation()).state,'BLOCKED');
 assert.equal(checkCorrection('A','A',100,validation()).state,'NONE');
 assert.equal(checkCorrection('A','B',99,null).score,null);
});
test('UI reads versioned reports and historical arrays without manufacturing scores',()=>{
 const report={version:'ACA_CONTEXT_REVIEW_V1',issues:[],context:assessContext(plan(),[row()],'Ceramic bowl'),requiresHumanReview:true,correction:{state:'VALIDATED',score:98,issues:[]}};
 assert.equal(readContextReview(report).correction.score,98);
 assert.deepEqual(contextualReviewSummary(report),{total:1,analyzed:1,compliant:1,needsReview:true});
 assert.equal(readContextReview([]),null);
 assert.equal(readContextReview({...report,correction:{state:'BLOCKED',score:100,issues:[]}}).correction.score,null);
});
test('one provider review call, explicit opt-in, no approval or publication mutation in executor',()=>{
 const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
 const rev=read('backend/src/translation-review/ai-translation-reviewer.service.ts');
 assert.equal((rev.match(/await generateText\(/g)||[]).length,1); assert.match(rev,/maxRetries: 0/);
 const ex=read('backend/src/translation-review/translation-review-executor.service.ts');
 assert.match(ex,/isReviewableValidation\(validation\)/); assert.match(ex,/aiReviewErrorMessage: REVIEW_IN_PROGRESS/);
 assert.match(ex,/stage: 'AI_REVIEW'/); assert.match(ex,/correction.state === 'VALIDATED' \? suggestion : null/);
 assert.doesNotMatch(ex,/status: 'APPROVED'|status: 'PUBLISHED'|\.publish\(|translationRegister|glossaryEntry\.update/);
 const queue=read('backend/src/translation-jobs/translation-queue.service.ts');
 assert.match(queue,/if \(!job.shop.settings\?\.enableAiReview\)/);
 const ui=read('app/routes/app._index.tsx');
 assert.match(ui,/Usa proposta IA nell’editor/); assert.match(ui,/Qualità proposta \(stima IA\)/); assert.match(ui,/JSON.stringify\(\{ enableAiReview: shopAutoAiReview \}\)/);
});

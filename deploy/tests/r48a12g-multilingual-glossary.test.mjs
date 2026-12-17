import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  glossaryFeatures, normalizeLinguisticProfile, analyzeGlossaryText, protectGlossaryTerms, restoreGlossaryTerms,
  glossaryTermSpans, glossaryAllowedTargets, formatGlossaryRulesForPrompt,
} from '../../backend/src/glossary/glossary-rule.utils.ts';
const read=p=>readFileSync(p,'utf8');
const profile={category:'COMPOUND_ADJECTIVE',mode:'CONTEXTUAL',feature:'HYPHENATED_COMPOUND',sourceVariants:['dipinta a mano','dipinte a mano'],targetVariants:['painted by hand','hand painted']};
const rule={id:'paint',glossaryId:'g',glossaryName:'Master',sourceTerm:'dipinto a mano',targetLocale:'en',targetTerm:'hand-painted',ruleType:'PREFERRED_TRANSLATION',caseSensitive:false,notes:null,linguisticProfile:profile};
const town={...rule,id:'town',sourceTerm:'Vietri',targetTerm:'Vietri sul Mare, Italy',linguisticProfile:undefined};

test('legacy empty profile remains exact; profiles are language-specific and fully validated',()=>{
 assert.equal(normalizeLinguisticProfile({},'PREFERRED_TRANSLATION','en').mode,'EXACT');
 assert.ok(glossaryFeatures('en-GB').includes('HYPHENATED_COMPOUND'));
 assert.ok(!glossaryFeatures('de').includes('HYPHENATED_COMPOUND'));
 assert.ok(glossaryFeatures('ja').includes('SCRIPT'));
 assert.deepEqual(glossaryFeatures('unknown'),['DEFAULT']);
 assert.deepEqual(normalizeLinguisticProfile(profile,'PREFERRED_TRANSLATION','en'),profile);
 for(const args of [[profile,'PREFERRED_TRANSLATION','ja'],[profile,'DO_NOT_TRANSLATE','en'],[profile,'PREFERRED_TRANSLATION','*'],[null,'PREFERRED_TRANSLATION','en'],[{...profile,mode:'EXACT'},'PREFERRED_TRANSLATION','en'],[{...profile,mode:'VARIANTS',targetVariants:[]},'PREFERRED_TRANSLATION','en']]) assert.throws(()=>normalizeLinguisticProfile(...args));
 assert.throws(()=>normalizeLinguisticProfile({...profile,sourceVariants:Array(21).fill('a')},'PREFERRED_TRANSLATION','en'));
});
test('aliases use longest matching whole phrases, deduplicate identical spans, preserve markup',()=>{
 const nested={...town,id:'short',sourceTerm:'mano',targetTerm:'hand'};
 const source='<a title="dipinta a mano">Ceramiche dipinte a mano</a> e piatto dipinto a mano.';
 const result=analyzeGlossaryText([rule,nested],source,'en');
 assert.equal(result.selected.length,2);
 assert.ok(result.selected.every(m=>m.rule.id==='paint'));
 assert.equal(analyzeGlossaryText([{...rule,linguisticProfile:{...profile,sourceVariants:['dipinto a mano','DIPINTO A MANO']}}],'dipinto a mano','en').selected.length,1);
});
test('simulation uses canonical forms; paid pipeline preserves only exact rules and shows source context',()=>{
 const source='Ceramica dipinta a mano di Vietri';
 const rules=[rule,town];
 const hypothetical=protectGlossaryTerms(source,rules,'en',true);
 assert.equal(restoreGlossaryTerms(hypothetical.text,hypothetical.protections),'Ceramica hand-painted di Vietri sul Mare, Italy');
 const paid=protectGlossaryTerms(source,rules,'en');
 assert.match(paid.text,/dipinta a mano/);
 assert.equal(paid.protections.length,1);
 assert.equal(paid.protections[0].rule.id,'town');
});
test('hyphenated target forms must be explicitly permitted and count as complete non-overlapping occurrences',()=>{
 assert.deepEqual(glossaryAllowedTargets(rule,'dipinta a mano'),['hand-painted','painted by hand','hand painted']);
 assert.equal(glossaryTermSpans('hand-painted and painted by hand',['hand-painted','painted','painted by hand'],false,true).length,2);
 assert.equal(glossaryTermSpans('not-hand-painted',['hand-painted'],false,true).length,0);
 assert.equal(glossaryTermSpans('hand‑painted',['hand-painted'],false,true).length,0);
 assert.equal(glossaryTermSpans('hand‑painted',['hand-painted','hand‑painted'],false,true).length,1);
 assert.equal(glossaryTermSpans('<a title="hand-painted">plate</a>',['hand-painted'],false,true).length,0);
});
test('a forbidden form or contradictory flexible alias blocks deterministic conflict resolution',()=>{
 const ban={...town,id:'ban',sourceTerm:'dipinta a mano',targetTerm:'painted by hand',ruleType:'FORBIDDEN_TRANSLATION'};
 assert.ok(analyzeGlossaryText([rule,ban],'dipinta a mano','en').conflicts.length);
 const different={...rule,id:'other',linguisticProfile:{...profile,targetVariants:['hand decorated']}};
 assert.ok(analyzeGlossaryText([rule,different],'dipinta a mano','en').conflicts.length);
});
test('LLM gets approved variants, source aliases and language guidance',()=>{
 const p=formatGlossaryRulesForPrompt([rule]).join('\n');
 assert.match(p,/painted by hand/);
 assert.match(p,/dipinta a mano/);
 assert.match(p,/HYPHENATED_COMPOUND/);
 assert.match(p,/without adding unlisted variants/);
});
test('frontend and backend share byte-identical profiles; paid preview isolated and metered',()=>{
 const block=s=>s.slice(s.indexOf('// BEGIN LANGUAGE PROFILE'),s.indexOf('// END LANGUAGE PROFILE'));
 assert.equal(block(read('app/lib/glossary-csv.ts')),block(read('backend/src/glossary/glossary-rule.utils.ts')));
 const src=read('backend/src/translation-engine/glossary-translation-preview.service.ts');
 assert.match(src,/confirmProviderUsage !== true/);
 assert.match(src,/pg_advisory_xact_lock/);
 assert.match(src,/sourceValue.length > 2000/);
 assert.ok(src.indexOf('translationUsageEvent.create')<src.indexOf('this.deepL.translate'));
 assert.match(src,/stage:'GLOSSARY_PREVIEW'/);
 assert.match(src,/this.validator.validate/);
 assert.doesNotMatch(src,/translationJob\.|translationJobItem\.|translationState\.|\.publish\(/);
 const controller=read('backend/src/translation-engine/glossary-translation-preview.controller.ts');
 assert.match(controller,/@UseGuards\(ShopifyAuthGuard\)/);
 assert.match(controller,/shop.shopDomain/);
 const route=read('app/routes/api.backend.glossary.translate-preview.ts');
 assert.match(route,/authenticate.admin/);
 const validator=read('backend/src/translation-validation/translation-validator.service.ts');
 assert.match(validator,/mode === 'CONTEXTUAL'/);
 assert.match(validator,/code:'GLOSSARY_CONTEXT_REVIEW_REQUIRED',severity:'WARNING'/);
 const schema=read('backend/prisma/schema.prisma');
 const sql=read('backend/prisma/migrations/20261217120000_glossary_linguistic_profiles/migration.sql');
 assert.match(schema,/linguisticProfile Json @default\("\{\}"\) @db.JsonB/);
 assert.match(sql,/ADD COLUMN "linguisticProfile" JSONB NOT NULL DEFAULT '\{\}'::jsonb/);
 assert.doesNotMatch(sql,/UPDATE |DELETE |DROP /i);
 const ui=read('app/routes/app._index.tsx');
 assert.match(ui,/glossaryFeatures\(glossaryDraft.targetLocale\)/);
 assert.match(ui,/label="Translate with DeepL"/);
 assert.match(ui,/confirmProviderUsage:true/);
 assert.match(ui,/setGlossaryRealPreview\(null\)/);
});

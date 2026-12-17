import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeGlossaryText, countGlossaryTerms, protectGlossaryTerms, restoreGlossaryTerms, selectGlossaryRulesForText, formatGlossaryRulesForPrompt } from '../../backend/src/glossary/glossary-rule.utils.ts';
const rule=(sourceTerm,targetTerm,options={})=>({id:sourceTerm+String(targetTerm),glossaryId:'g',glossaryName:'Master',sourceTerm,targetTerm,targetLocale:'en',ruleType:'PREFERRED_TRANSLATION',caseSensitive:false,notes:null,...options});
const vietri=['Vietri','Vietri sul Mare','Vietri sul Mare, Italia'].map(t=>rule(t,'Vietri sul Mare, Italy'));
const preview=(source,rules=vietri,locale='en')=>{const p=protectGlossaryTerms(source,rules,locale);return restoreGlossaryTerms(p.text,p.protections);};
test('longest match each Vietri alias is replaced once',()=>{
 for(const r of vietri) assert.equal(preview(r.sourceTerm),'Vietri sul Mare, Italy');
 assert.equal(preview('Vietri sul Mare, Italia e Vietri.'),'Vietri sul Mare, Italy e Vietri sul Mare, Italy.');
 assert.equal(selectGlossaryRulesForText(vietri,'Vietri sul Mare, Italia','en').length,1);
});
test('whole word, whitespace, punctuation, accents and case',()=>{
 assert.equal(preview("Vietrificato, VIETRI   sul Mare; l’Vietri!"),"Vietrificato, Vietri sul Mare, Italy; l’Vietri sul Mare, Italy!");
 assert.equal(preview('Caffè e caffè',[rule('Caffè','Coffee',{caseSensitive:true})]),'Coffee e caffè');
 assert.equal(preview('京都の陶器',[rule('京都','Kyoto')]),'Kyotoの陶器');
});
test('technical segments including attributes, links, Liquid and code are not matched',()=>{
 const source='<a title="> Vietri" href="https://site/Vietri">Vietri</a> {{ Vietri }} {% Vietri %} {Vietri} /pages/Vietri <code>Vietri</code>';
 assert.equal(preview(source),source.replace('>Vietri</a>','>Vietri sul Mare, Italy</a>'));
 assert.equal(countGlossaryTerms(source,'Vietri',false),1);
});
test('disabled, exact locale and wildcard precedence',()=>{
 const rules=[rule('Vietri','Generic',{targetLocale:'*'}),rule('Vietri','English'),rule('Vietri','French',{targetLocale:'fr'}),rule('Vietri','Disabled',{enabled:false})];
 assert.equal(preview('Vietri',rules,'en-US'),'English');
 assert.equal(preview('Vietri',rules,'ja'),'Generic');
 assert.equal(preview('Vietri',rules,'fr'),'French');
});
test('literal protection retains spelling; replacement never recurses',()=>{
 assert.equal(preview('ACA e VIETRI',[rule('aca',null,{ruleType:'DO_NOT_TRANSLATE'}),...vietri]),'ACA e Vietri sul Mare, Italy');
 assert.equal(preview('uno',[rule('uno','due'),rule('due','tre')]),'due');
});
test('conflicting positive rule is reported and cannot silently protect',()=>{
 const rules=[rule('Vietri','One'),rule('Vietri','Two')];
 const a=analyzeGlossaryText(rules,'Vietri','en');
 assert.equal(a.conflicts.length,2);
 assert.equal(selectGlossaryRulesForText(rules,'Vietri','en').length,2);
 assert.equal(preview('Vietri',rules),'Vietri');
});
test('forbidden target retained as a constraint, never substituted',()=>{
 const f=rule('Vietri','Vietri sul Mare, Italy',{ruleType:'FORBIDDEN_TRANSLATION'});
 const a=analyzeGlossaryText([...vietri,f],'Vietri sul Mare','en');
 assert.ok(a.conflicts.length);
 assert.ok(a.selected.some(m=>m.rule.ruleType==='FORBIDDEN_TRANSLATION'));
 assert.equal(preview('Vietri sul Mare',[...vietri,f]),'Vietri sul Mare');
});
test('provider token duplicates and tokens placed inside attributes remain unresolved',()=>{
 const p=protectGlossaryTerms('Vietri',vietri,'en'), token=p.protections[0].token;
 assert.equal(restoreGlossaryTerms(token+' '+token,p.protections),'Vietri sul Mare, Italy '+token);
 assert.equal(restoreGlossaryTerms('<a title="'+token+'">'+token+'</a>',p.protections),'<a title="'+token+'">Vietri sul Mare, Italy</a>');
});
test('multiple occurrences get distinct tokens',()=>{
 const p=protectGlossaryTerms('Vietri e Vietri',vietri,'en');
 assert.equal(new Set(p.protections.map(x=>x.token)).size,2);
});
test('LLM gets applicable rules, explicit longest match instructions',()=>{
 const prompt=formatGlossaryRulesForPrompt(selectGlossaryRulesForText(vietri,'Vietri sul Mare','en')).join('\n');
 assert.match(prompt,/longest matching complete source phrases/);
 assert.equal((prompt.match(/PREFERRED_TRANSLATION:/g)||[]).length,1);
});
test('same authenticated preview engine, no mutation or provider call',()=>{
 const controller=readFileSync('backend/src/glossary/glossary.controller.ts','utf8');
 const svc=readFileSync('backend/src/glossary/glossary.service.ts','utf8');
 const route=readFileSync('app/routes/api.backend.glossary.preview.ts','utf8');
 assert.match(controller,/@UseGuards\(\s*ShopifyAuthGuard/);
 assert.match(controller,/@Post\('preview'\)/);
 assert.match(route,/authenticate.admin/);
 const previewMethod=svc.slice(svc.indexOf('async preview('),svc.indexOf('private async loadRules'));
 assert.match(previewMethod,/analyzeGlossaryText/);
 assert.match(previewMethod,/protectGlossaryTerms/);
 assert.doesNotMatch(previewMethod,/\.create\(|\.update\(|\.delete\(|\.translate\(/);
});
test('strict publication repeats deterministic validation before write permit',()=>{
 const src=readFileSync('backend/src/translation-publication/strict-translation-publication.service.ts','utf8');
 assert.ok(src.indexOf('GLOSSARY_REVALIDATION_BLOCKED')<src.indexOf('const permit ='));
 assert.match(src,/this.glossary.resolveRulesForText/);
 assert.match(src,/review\.warningCount/);
});
test('glossary workspace contains localized preview, CSV confirmation, filters and aligned controls',()=>{
 const src=readFileSync('app/routes/app._index.tsx','utf8');
 const it=readFileSync('app/lib/ui-language.ts','utf8');
 assert.match(src,/aca-glossary-workspace/);
 assert.match(src,/CSV import preview/);
 assert.match(src,/Confirm import/);
 assert.match(src,/glossaryWarningFilter/);
 assert.match(src,/glossaryTestLocale/);
 assert.match(it,/"Glossary playground": "Test glossario"/);
 assert.match(it,/"Master Glossary": "Glossario principale"/);
 assert.match(src,/aca-glossary-workspace \.aca-btn, \.aca-glossary-workspace \.aca-action-button/);
});

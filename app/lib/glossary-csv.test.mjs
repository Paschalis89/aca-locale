import test from 'node:test';
import assert from 'node:assert/strict';
import {planGlossaryCsv,encodeGlossaryCsv,parseGlossaryCsv,glossaryConfigurationWarnings} from './glossary-csv.ts';
test('legacy CSV round-trip Japanese, comma, quotes and newline',()=>{
 const rows=[['source_term','target_locale','target_term','rule_type','notes'],['京都','en','Kyoto, Japan','PREFERRED_TRANSLATION','Note "quoted"\nline']];
 assert.deepEqual(parseGlossaryCsv('\uFEFF'+encodeGlossaryCsv(rows)),rows);
 assert.equal(planGlossaryCsv(encodeGlossaryCsv(rows),[])[0].payload.targetTerm,'Kyoto, Japan');
});
test('duplicate, malformed boolean, missing target and bad locale reported',()=>{
 const csv='source_term,target_locale,target_term,rule_type,enabled\nA,en,B,REQUIRED,true\nA,en,B,REQUIRED,true\nB,en,,REQUIRED,true\nC,en,D,REQUIRED,maybe\nD,123,E,REQUIRED,true';
 const r=planGlossaryCsv(csv,[]);
 assert.equal(r[0].payload.ruleType,'PREFERRED_TRANSLATION');
 assert.equal(r.filter(x=>x.problem).length,4);
});
test('existing rule is identified, not written in preview',()=>{
 const existing={id:'old',sourceTerm:'Vietri',targetLocale:'en',targetTerm:'Old',ruleType:'PREFERRED_TRANSLATION',enabled:true,caseSensitive:false,notes:null};
 const r=planGlossaryCsv('source_term,target_locale,target_term,rule_type\nVietri,en,New,REQUIRED',[existing]);
 assert.equal(r[0].existingId,'old');
 assert.equal(existing.targetTerm,'Old');
});
test('rejects malformed or unknown columns',()=>{
 assert.throws(()=>planGlossaryCsv('source_term,rule_type,priority\nA,REQUIRED,10',[]),/columns/);
 assert.throws(()=>parseGlossaryCsv('a,b\n"unclosed,c'),/quoting/);
});
test('warn about configuration overlap and reject direct contradictory CSV rules',()=>{
 const rule={id:'a',sourceTerm:'Vietri',targetLocale:'en',targetTerm:'A',ruleType:'PREFERRED_TRANSLATION',enabled:true,caseSensitive:false};
 const conflict={...rule,id:'b',targetTerm:'B'};
 assert.equal(glossaryConfigurationWarnings([rule,conflict]).a,'conflict');
 const next={...rule,id:'c',sourceTerm:'Vietri sul Mare'};
 assert.equal(glossaryConfigurationWarnings([rule,next]).a,'overlap');
 const r=planGlossaryCsv('source_term,target_locale,target_term,rule_type\nVietri,en,A,FORBIDDEN',[rule]);
 assert.equal(r[0].problem,'Conflicting CSV rule');
});

test('language profile CSV round-trips variants; legacy update preserves existing profile',()=>{
 const profile={category:'COMPOUND_ADJECTIVE',mode:'CONTEXTUAL',feature:'HYPHENATED_COMPOUND',sourceVariants:['dipinta a mano'],targetVariants:['painted by hand']};
 const header=['source_term','target_locale','target_term','rule_type','linguistic_profile'];
 const row=['dipinto a mano','en','hand-painted','REQUIRED',JSON.stringify(profile)];
 const preview=planGlossaryCsv(encodeGlossaryCsv([header,row]),[])[0];
 assert.deepEqual(preview.payload.linguisticProfile,profile);
 const old={id:'old',...preview.payload};
 const legacy=planGlossaryCsv(encodeGlossaryCsv([header.slice(0,4),row.slice(0,4)]),[old])[0];
 assert.equal(legacy.existingId,'old');
 assert.equal(legacy.payload.linguisticProfile,undefined);
 const wrong=planGlossaryCsv(encodeGlossaryCsv([header,[row[0],'ja',...row.slice(2)]]),[])[0];
 assert.match(wrong.problem,/selected language/);
});

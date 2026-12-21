import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('12S automatic check receives the new packet for both standard and theme, including undo',()=>{
 const ui=read('app/routes/app._index.tsx');
 const submit=ui.slice(ui.indexOf('const submitGuideDecisions='),ui.indexOf('const resetGuideCheck='));
 assert.match(submit,/guidePacket\(activeGuide.snapshot,decisions\)/);
 assert.match(submit,/checkThemeGlossary\(undefined,packet\?\?null\)/);
 assert.match(submit,/checkReviewValue\(undefined,packet\?\?null\)/);
 assert.match(ui,/nextPacket===null\?undefined:nextPacket/);
 assert.match(ui,/setGuideCheckAttempt\(\{key,value,phase:"checking"\}\)/);
 assert.match(ui,/phase:"failed"/);
 assert.match(ui,/result\?\.guidance\?\.snapshot!==packet.snapshot/);
 assert.match(ui,/result.validation.guidance\?\.snapshot!==packet.snapshot/);
 assert.match(ui,/guideBlocksApproval=!\["ready","unchecked"\]\.includes\(guideStatus.kind\)/);
});
test('12S group review gives confirmation, next unresolved group, independent search and status',()=>{
 const panel=read('app/lib/guided-glossary-review-panel.tsx');
 for(const marker of ['Regole da verificare','Mancanze da gestire','Accetta tutte le eccezioni terminologiche','Conferma e verifica','Motivo dell’eccezione','Stessa struttura','Passaggi con termine intero','Riprova controllo','Ricarica regole e azzera eccezioni','nextOpenGroup'])assert.ok(panel.includes(marker),marker);
 assert.match(panel,/onDecisions\(next\)/);
 assert.match(panel,/confirmation.mode!=="one"&&!confirmedAll/);
 assert.match(panel,/onLocate\(passage.start,passage.end\)/);
});
test('12S structural suggestions require matching block sequence; fingerprint and saved audit remain compatible',()=>{
 const guide=read('backend/src/translation-validation/guided-glossary-review.ts');
 assert.match(guide,/sourceBlocks.signature.every/);
 assert.match(guide,/suggestedPassageId:suggested\?\.id\?\?null/);
 assert.doesNotMatch(guide,/hit.start\/Math.max/);
 assert.match(guide,/contentFingerprint=digest\(\[identity,result.version/);
 assert.match(guide,/verifySavedGlossaryExceptions/);
});
test('12S production deploy verifies the exact 12R parent tree, keeps every DB signature and only checks migrations',()=>{
 const script=read('deploy/scripts/deploy-r48a12s.sh');
 assert.match(script,/git rev-parse HEAD\^1\^\{tree\}/);
 assert.match(script,/cd90fd54fc5282ea87c4aa199c49429ebe21b285/);
 for(const signature of ['glossary_signature','theme_signature','translation_signature','workspace_signature','usage_signature','scan_signature','job_signature'])assert.ok(script.includes(signature));
 assert.match(script,/prisma migrate status/);
 assert.doesNotMatch(script,/prisma migrate deploy/);
 assert.match(script,/backup\.sh/);
 assert.match(script,/qa-r48a12s\.sh/);
});

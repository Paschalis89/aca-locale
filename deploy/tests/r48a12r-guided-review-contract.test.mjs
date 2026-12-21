import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('12R guided review is explicit and bound to the exact editor value',()=>{
  const ui=read('app/routes/app._index.tsx');
  const panel=read('app/lib/guided-glossary-review-panel.tsx');
  assert.match(ui,/standardCheck\.value===editor\.value/);
  assert.match(ui,/themeGlossaryCheck\.value === editor\.value/);
  assert.match(ui,/guideState\?\.snapshot===activeGuide\.snapshot/);
  assert.match(ui,/guideBlocksApproval/);
  assert.match(panel,/Conferma e verifica/);
  assert.match(panel,/Motivo dell’eccezione/);
  assert.match(panel,/onLocate\(passage\.start,passage\.end\)/);
  assert.match(panel,/replaceGuidedPassage/);
  assert.match(panel,/targetPassageId:confirmation\.passageId/);
});
test('12R exception handling is shared by standard/theme and verified on publication',()=>{
  const standard=read('backend/src/translation-human-review/translation-human-review.service.ts');
  const theme=read('backend/src/translation-jobs/theme-draft-translation.service.ts');
  const publish=read('backend/src/translation-publication/translation-publication.service.ts');
  const validator=read('backend/src/translation-validation/translation-validator.service.ts');
  const guide=read('backend/src/translation-validation/guided-glossary-review.ts');
  assert.match(standard,/glossaryExceptions/);
  assert.match(theme,/guidedGlossaryReview/);
  assert.match(read("backend/src/translation-jobs/theme-translation-drafts.controller.ts"),/glossaryExceptions/);
  assert.match(theme,/verifySavedGlossaryExceptions/);
  assert.match(publish,/verifySavedGlossaryExceptions/);
  assert.match(publish,/strictClaimToken/);
  assert.match(validator,/deterministic-v7-guided-review/);
  assert.match(guide,/GLOSSARY_REQUIRED_TERM_MISSING/);
  assert.match(guide,/GLOSSARY_MANUAL_EXCEPTION/);
  assert.match(guide,/contentFingerprint/);
  assert.match(guide,/remainingCount:remaining/);
});
test('12R deploy verifies baseline parent tree and preserves all saved data',()=>{
  const deploy=read('deploy/scripts/deploy-r48a12r.sh');
  for(const name of ['glossary_signature','theme_signature','translation_signature','workspace_signature','usage_signature','scan_signature','job_signature']) assert.match(deploy,new RegExp(name));
  assert.match(deploy,/git rev-parse HEAD\^1\^\{tree\}/);
  assert.match(deploy,/prisma migrate status/);
  assert.doesNotMatch(deploy,/prisma migrate deploy/);
  assert.match(deploy,/backup\.sh/);
  assert.match(deploy,/qa-r48a12r\.sh/);
});

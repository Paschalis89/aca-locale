import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('13C.4 both restored choices remain editable and no provider call or approval is made',()=>{
  const ui=read('app/routes/app._index.tsx');
  const restore=ui.slice(ui.indexOf('const restoreReviewChoice='),ui.indexOf('const confirmReviewExit='));
  assert.match(restore,/updateReviewValue\(value\)/);
  assert.match(restore,/setGuideBaseline\(null\)/);
  assert.doesNotMatch(restore,/apiCall\(|approveItem\(|publish/);
  assert.equal((ui.match(/onClick=\{\(\)=>restoreReviewChoice\(initialReviewValue\)\}/g)||[]).length,2);
  assert.match(ui,/onClick=\{\(\)=>restoreReviewChoice\(report.suggestedTranslation!\)\}/);
  assert.doesNotMatch(ui,/disabled=\{Boolean\(busyAction\)\|\|editorDirty[^}]*\} onClick=\{\(\)=>restoreReviewChoice/);
});
test('13C.4 navigation prompts to discard unsaved text, notes and guided choices rather than disables menu',()=>{
  const ui=read('app/routes/app._index.tsx');
  assert.match(ui,/const navigationLocked=Boolean\(busyAction\);/);
  assert.match(ui,/confirm:async\(\)=>\{discardReviewEdits\(\);action\(\);\}/);
  assert.match(ui,/const navigateWorkspace=\(page:WorkspacePage\)=>confirmReviewExit/);
  assert.match(ui,/savedThemeReport\|\|field.aiAutoAttemptRevision/);
  assert.match(ui,/Ultima revisione IA/);
  assert.match(ui,/Analisi salvata nel database/);
  assert.match(ui,/!themeReportCurrent\|\|report.rulesChanged/);
});
test('13C.4 pricing and layout are scoped to catalog, scanner, publications, review',()=>{
  const ui=read('app/routes/app._index.tsx'), css=read('app/lib/content-preview.css');
  assert.match(ui,/apiCall\("\/api\/backend\/usage-pricing", \{\}, false\).catch\(\(\)=>null\)/);
  assert.match(ui,/Prezzo non reperibile/);
  for(const name of ['aca-13c4-review-toolbar','aca-13c4-catalog-price','aca-ts-field-info .aca-13c3-media','aca-pz-row>input'])assert.ok(css.includes(name),name);
});

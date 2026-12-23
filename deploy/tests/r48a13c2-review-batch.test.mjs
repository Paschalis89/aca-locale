import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync('app/routes/app._index.tsx','utf8');
const gateway=readFileSync('app/routes/api.shopify.theme-drafts.ts','utf8');
const between=(start,end)=>ui.slice(ui.indexOf(start),ui.indexOf(end,ui.indexOf(start)+start.length));
test('ACA confirmation replaces native confirm and explicitly gates settings and automation mutations',()=>{
  assert.doesNotMatch(ui,/window\.confirm\(/);
  assert.match(ui,/projectConfirmation\?<ReviewConfirmDialog/);
  assert.match(ui,/projectConfirmResolver\.current\?\.\(false\)/);
  assert.match(ui,/if\(automationSchedulerEnabled&&!automationSavedSnapshot\?\.enabled&&!await askProjectConfirmation/);
  assert.match(ui,/if\(value && !await askProjectConfirmation/);
  assert.match(ui,/if\(shopAutoAiReview&&!await askProjectConfirmation/);
  const dialog=ui.slice(ui.indexOf('function ReviewConfirmDialog'),ui.indexOf('function ReadOnlyBlock'));
  assert.match(dialog,/showModal\(/);
  assert.match(dialog,/onCancel\(\)/);
  assert.match(dialog,/submitted\.current/);
});
test('theme batch is confined to confirmed active work and starts the durable backend batch',()=>{
  const batch=between('const translateThemeDraftAll','const reviewThemeDraftField');
  for(const marker of ['setJobConfirmation','isArchived("THEME",draft.id)','themeBatchLock.current=true','batch-preview','batch-start','maxEstimatedCharacters:quote.estimatedCharacters','await loadThemeDrafts()']) assert.ok(batch.includes(marker),marker);
  assert.doesNotMatch(batch,/executeThemeBatch|intent:"(?:publish-approved|review)"|decision:"APPROVE"|translationsRegister/);
  assert.match(ui,/Traduci tutti/);
  assert.match(ui,/Traduci prossimo campo con DeepL/);
  assert.match(ui,/Ferma dopo il campo corrente/);
  const translate=gateway.slice(gateway.indexOf('if (requested?.intent === "translate-next")'),gateway.indexOf('query AcaThemeDraftTranslate'));
  assert.match(translate,/requested\.expectedField\?\.key !== next\.key/);
  assert.match(translate,/requested\.expectedField\?\.digest !== next\.digest/);
  assert.match(translate,/BATCH_FIELD_CHANGED/);
});
test('review result, separate suggestion, and settings spacing coexist with existing protected editor',()=>{
  for(const marker of ['aca-13c2-overview','aca-13c2-issues','aca-13c2-settings-optins','aca-13c1-suggestion','aca-ry-protected','Usa suggerimento IA','Mantieni traduzione','Nota di revisione (facoltativa)']) assert.ok(ui.includes(marker),marker);
  assert.match(ui,/\.aca-13c2-settings-optins\{display:grid;gap:12px/);
});

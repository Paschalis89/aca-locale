import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const be=read('backend/src/translation-jobs/theme-draft-translation.service.ts');
const gateway=read('app/routes/api.shopify.theme-drafts.ts');
const ui=read('app/routes/app._index.tsx');
test('Theme revisions use current glossary, deterministic validator and preserve published history',()=>{
  assert.match(be,/decision === 'CHECK'/);
  assert.match(be,/resolveRulesForText\(shopDomain, draft.sourceLocale, draft.targetLocale, item.sourceValue\)/);
  assert.match(be,/item\.revisionHistory = \[\.\.\.history/);
  assert.match(be,/if \(item.itemStatus === 'PUBLISHED'\) item.expectedTargetDigest = hashValue/);
  assert.match(be,/decision === 'CANCEL_REVISION'/);
  assert.match(be,/if \(!validation.passed\) throw new BadRequestException/);
  assert.match(ui,/Controlla glossario/);
  assert.match(ui,/Riapri campo tema/);
  assert.match(ui,/Testo tema da approvare/);
  assert.match(ui,/Versioni precedenti/);
});
test('Safe publication verifies source, existing global value and fresh approval, claims before mutation',()=>{
  assert.match(gateway,/APPROVAL_CHANGED/);
  assert.match(gateway,/revisionTargetMatches\(item.expectedTargetDigest/);
  assert.match(gateway,/source\.digest !== item\.digest/);
  assert.ok(gateway.indexOf('claim-publication')<gateway.indexOf('mutation AcaThemePublish'));
  assert.ok(gateway.indexOf('verification.status !== "VERIFIED"')<gateway.indexOf('record-publication'));
  assert.match(be,/status: 'PUBLISHING'/);
  assert.match(be,/item\.publicationClaim && claim\.alreadyCurrent/);
  assert.match(be,/receipt.token !== item.publicationClaim.token/);
  assert.match(be,/reconciliationOnly: true/);
});
test('Theme edits use optimistic concurrency and no implicit publishing or bulk provider work',()=>{
  const review=be.slice(be.indexOf('  async review('),be.indexOf('  async claimPublication('));
  assert.match(review,/item.reviewRevision \?\? null/);
  assert.match(review,/updatedAt: draft.updatedAt/);
  assert.doesNotMatch(review,/getProvider|translationsRegister|recordPublication/);
  assert.match(ui,/revision:selectedThemeReview.field.reviewRevision\?\?null/);
});

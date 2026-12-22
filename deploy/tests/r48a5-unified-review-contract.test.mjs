import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const src = readFileSync('app/routes/app._index.tsx', 'utf8');
const start=src.indexOf('{activeTab === "review" ? (\n          <div className="aca-layout-review aca-review-studio">');
const end=src.indexOf('{activeTab === "markets" ? (',start);
assert.ok(start>=0&&end>start,'Unified review section missing');
const review=src.slice(start,end);
test('Only one review layout remains, with no separate theme review card',()=>{
  assert.match(review,/Coda di revisione unificata/);
  assert.match(review,/Revisione umana/);
  assert.doesNotMatch(review,/Revisione temi Shopify/);
});
test('Origin, locale, resource type, state and search filter theme proposals',()=>{
  assert.match(src,/const themeReviewEntries = useMemo/);
  for(const name of ['reviewOrigin','reviewLocale','reviewType','reviewStatus','reviewSearch']) assert.match(src.slice(src.indexOf('const scopedThemeReviews'),src.indexOf('const selectedThemeReview =')),new RegExp(name));
  assert.match(review,/Origine revisione/);
  assert.match(review,/themeReviewEntries\.map/);
  assert.match(review,/standardReviewEntries\.map/);
});
test('Standard job approval and publication remain on existing actions',()=>{
  assert.match(review,/onClick=\{approveItem\}/);
  assert.match(review,/onClick=\{rejectItem\}/);
  assert.match(review,/onClick=\{publishItem\}/);
  assert.match(review,/bulkApproveSelected\(\)/);
  assert.match(review,/reviewOrigin === "THEME"/);
});
test('Theme proposals use the guarded approval and discard endpoints without implicit publication',()=>{
  assert.match(review,/reviewThemeDraftField\(selectedThemeReview\.draft\.id, selectedThemeReview\.field\.key, "APPROVE"\)/);
  assert.match(review,/discardProposal\("THEME",selectedThemeReview\.draft\.id,selectedThemeReview\.field\.key,editor\.note\.trim\(\)\|\|undefined\)/);
  assert.match(review,/selectedThemeReview\.field\.validationPassed === true/);
  assert.match(review,/Testo tema da approvare/);
  assert.match(review,/Riapri campo tema/);
  assert.doesNotMatch(review,/onClick=\{\(\) => void publishThemeDraft/);
});
test('Bulk checkboxes and pagination remain standard-only',()=>{
  assert.match(review,/reviewOrigin !== "THEME" \? standardReviewEntries\.map/);
  assert.match(review,/reviewOrigin !== "THEME" \? <div className="aca-actions aca-review-pagination"/);
  assert.match(review,/Selezione multipla disponibile solo per i job standard/);
});
test('Review details show theme resource and separate totals without false global counts',()=>{
  assert.match(review,/selectedThemeReview\.draft\.resourceGid/);
  assert.match(review,/selectedThemeReview\.draft\.themeId/);
  assert.match(review,/Totale standard/);
  assert.match(review,/Proposte tema filtrate/);
  assert.match(src,/openThemeReview\(id,status\)/);
});

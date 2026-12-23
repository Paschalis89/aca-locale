import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../app/routes/app._index.tsx', import.meta.url), 'utf8');
test('Theme proposals and jobs use identical actionable row component', () => {
  assert.match(src, /className=\{`aca-review-row \$\{reviewSelection===themeKey/);
  assert.match(src, /className=\{`aca-review-row \$\{reviewSelection===standardKey/);
  assert.match(src, /aria-label=\{`\$\{language==="it"\?"Revisiona proposta tema"/);
  assert.match(src, /const key=themeKey\(draft.id,field.key\);if\(key!==reviewSelection\)confirmReviewExit\(\(\)=>selectReview\(key\)\)/);
});
test('Theme proposal rows reserve checkbox width without exposing bulk selection', () => {
  assert.match(src, /className="aca-review-selection-spacer"/);
  assert.match(src, /\.aca-review-selection-spacer \{ width: 17px;/);
  assert.match(src, /reviewOrigin !== "THEME" \? standardReviewEntries.map/);
});
test('Long keys and GIDs wrap without forcing horizontal scrolling', () => {
  assert.match(src, /\.aca-review-list \{[^}]+overflow-x: hidden/);
  assert.match(src, /\.aca-review-row > div:first-child \{ flex: 1 1 0; min-width: 0/);
  assert.match(src, /\.aca-review-field-name \{ display: block/);
});
test('Theme rows expose separate validation and DeepL metadata', () => {
  assert.match(src, /field.validationPassed===true\?"PASS"/);
  assert.match(src, /Bozza tema Shopify/);
  assert.match(src, /field.itemStatus\s*\?\?\s*"PENDING"/);
});
test('Theme review approval and publication remain separate', () => {
  assert.match(src, /reviewThemeDraftField\(selectedThemeReview.draft.id/);
  assert.match(src, /Pubblicazione":"Publication"/);
  assert.match(src, /publishApprovedThemeField\(selectedThemeReview\.draft\.id, selectedThemeReview\.field\.key\)/);
  assert.match(src, /selectedThemeReview\.field\.itemStatus === "APPROVED"/);
  assert.match(src, /Pubblica su Shopify/);
});

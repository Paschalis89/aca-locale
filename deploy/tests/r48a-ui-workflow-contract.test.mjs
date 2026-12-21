import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const src=readFileSync('app/routes/app._index.tsx','utf8');
const between=(a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x+1);assert.ok(x>=0&&y>x,`${a} section missing`);return src.slice(x,y)};
const scanner=between('{activeTab === "scanner" && scannerMode==="THEME" ? (\n          <div id="aca-theme-tool-advanced"', '{activeTab === "seo" ? (');
const jobs=between('{activeTab === "jobs" ? (', '{activeTab === "review" ? (\n          <div className="aca-layout-review aca-review-studio">');
const review=between('{activeTab === "review" ? (\n          <div className="aca-layout-review aca-review-studio">', '{activeTab === "markets" ? (');
const settings=between('{activeTab === "settings" ? (', '{activeTab === "budget" ? (');
test('Theme inventory belongs to Settings; scanner retains category audit',()=>{
  assert.match(settings,/Temi disponibili su Shopify/);
  assert.match(settings,/loadShopifyThemeInventory/);
  assert.doesNotMatch(scanner,/shopifyThemes\.themes\.map/);
  assert.match(scanner,/Analizza categoria/);
});
test('Creating a theme draft opens Jobs, without starting DeepL',()=>{
  assert.match(src,/setThemeDraftResult\(draft\);\s*setSelectedThemeDraftId\(draft.id\);\s*await loadThemeDrafts\(\);\s*setActiveTab\("jobs"\)/);
  assert.match(scanner,/Crea bozza lavoro/);
});
test('Jobs contain execution only, not text or approval actions',()=>{
  assert.match(jobs,/Tutti i lavori di traduzione/);
  assert.doesNotMatch(jobs,/title=\{language === "it" \? "Lavori temi Shopify"/);
  assert.match(jobs,/translateThemeDraftNext\(draft.id\)/);
  assert.match(jobs,/open(?:Standard|Theme)Review\(/);
  assert.doesNotMatch(jobs,/reviewThemeDraftField\(/);
  assert.doesNotMatch(jobs,/item\.sourceValue/);
  assert.doesNotMatch(jobs,/item\.translatedValue/);
});
test('Human approval of theme proposals is in Review only',()=>{
  assert.match(review,/Coda di revisione unificata/);
  assert.match(review,/selectedThemeReview\.field\.sourceValue/);
  assert.match(review,/selectedThemeReview\.field\.translatedValue/);
  assert.match(review,/reviewThemeDraftField\(selectedThemeReview\.draft\.id, selectedThemeReview\.field\.key, "APPROVE"\)/);
  assert.match(review,/discardProposal\("THEME",selectedThemeReview\.draft\.id,selectedThemeReview\.field\.key\)/);
});
test('No backend changes, theme review does not publish to Shopify',()=>{
  assert.doesNotMatch(review,/publishThemeDraft|publishTheme\(/);
  assert.match(src,/if \(activeTab === "review"\) \{ void loadThemeDrafts\(\);/);
});

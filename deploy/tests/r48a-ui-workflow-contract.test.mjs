import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const src=readFileSync('app/routes/app._index.tsx','utf8');
const between=(a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x+1);assert.ok(x>=0&&y>x,`${a} section missing`);return src.slice(x,y)};
const scanner=between('{activeTab === "scanner" ? (\n          <Card', '{activeTab === "seo" ? (');
const jobs=between('{activeTab === "jobs" ? (', '{activeTab === "review" ? (\n          <Card');
const review=between('{activeTab === "review" ? (\n          <Card', '{activeTab === "review" ? (\n          <div className="aca-layout-review">');
const settings=between('{activeTab === "settings" ? (', '<Card title={uiTranslate("Usage Pricing (USD)"');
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
  assert.match(jobs,/setActiveTab\("review"\)/);
  assert.doesNotMatch(jobs,/reviewThemeDraftField\(/);
  assert.doesNotMatch(jobs,/item\.sourceValue/);
  assert.doesNotMatch(jobs,/item\.translatedValue/);
});
test('Human approval of theme proposals is in Review only',()=>{
  assert.match(review,/Revisione temi Shopify/);
  assert.match(review,/item\.sourceValue/);
  assert.match(review,/item\.translatedValue/);
  assert.match(review,/reviewThemeDraftField\(draft.id, item.key, "APPROVE"\)/);
  assert.match(review,/reviewThemeDraftField\(draft.id, item.key, "REJECT"\)/);
});
test('No backend changes, theme review does not publish to Shopify',()=>{
  assert.doesNotMatch(review,/publishTheme|publishThemeDraft|publication\/confirm/);
  assert.match(src,/if \(activeTab === "review"\) \{ void loadThemeDrafts\(\); \}/);
});

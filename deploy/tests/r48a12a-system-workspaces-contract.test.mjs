import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatKnownUsageCost } from '../../app/lib/usage-analytics.ts';
const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const source = read('app/routes/app._index.tsx');
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start) + 1));
const usage = section('{activeTab === "usage" ? (', '{activeTab === "settings" && settingsView==="general" ? (');
const settings = section('{activeTab === "settings" && settingsView==="general" ? (', '{activeTab === "budget" ? (');
const budget = section('{activeTab === "budget" ? (', '</main>');
const service = read('backend/src/shops/shops.service.ts');
const approval = read('backend/src/translation-jobs/automatic-approval.service.ts');
test('12A adds Budget to the existing system navigation, without changing route architecture', () => {
  assert.match(source, /contextAction\("budget","Budget",activeTab==="budget"/);
  assert.match(source, /contextAction\("ai-core","ACA AI Core",activeTab==="ai-core"/);
  assert.match(source, /setActiveTab\("budget"\)/);
  assert.match(source, /getElementById\("aca-budget-pricing"\)/);
});
test('12A usage contains real summaries, coverage and quick actions, not pricing mutations', () => {
  for (const term of ['usageSummary.byStage', 'usageSummary.byProvider', 'usageSummary.totals.costedEvents', 'CostCoverage', 'Azioni rapide', 'openBudgetPricing']) assert.ok(usage.includes(term), term);
  assert.doesNotMatch(usage, /saveAiBudget|savePricing|pricingRows\.map/);
});
test('12A budget owns existing versioned pricing, preview, advisory budget, alerts and reliability', () => {
  for (const term of ['saveAiBudget()', 'savePricing()', 'previewPricing()', 'pricingRows.map', 'aiBudget.alerts', 'aiBudget.recentFailures', 'DailyCostTrend', 'aiBudget.sampledEvents', 'aiBudget.incomplete']) assert.ok(budget.includes(term), term);
  assert.match(source, /expectedVersion: pricingVersion/);
  assert.match(source, /expectedVersion: aiBudget\?\.version/);
  assert.match(budget, /Non blocca traduzioni/);
  assert.match(budget, /aiBudget\.incomplete \|\| aiBudget\.monthlyBudgetUsd === 0 \? "—"/);
});
test('12A settings preserves theme inventory and provider controls, and removes budget and pricing editors', () => {
  for (const term of ['loadShopifyThemeInventory', 'checkAiProviderConnections', 'browseAiModels', 'saveAiConfiguration', 'Revisione umana obbligatoria']) assert.ok(settings.includes(term), term);
  assert.doesNotMatch(settings, /savePricing\(|saveAiBudget\(|pricingRows\.map|AI usage & pricing status/);
  assert.match(settings, /disabled=\{!aiConfigurationLoaded \|\| aiConfigurationLoading\}/);
  assert.match(source, /apiCall\("\/api\/backend\/ai-configuration", \{\}, false\)/);
  assert.doesNotMatch(source, /const latest = jobs\[0\];[\s\S]{0,100}setAiConfiguration/);
});
test('12A authenticated shop patch preserves one-field human-review guard', () => {
  const controller = read('backend/src/shops/shops.controller.ts');
  const proxy = read('app/routes/api.backend.shops.current.ts');
  assert.match(controller, /@Patch\('current'\)\s*@UseGuards\(ShopifyAuthGuard\)/);
  assert.match(controller, /updateReviewSettings\(context\.shopDomain, body\)/);
  assert.match(proxy, /request\.method !== 'PATCH'/);
  assert.match(service, /Object\.keys\(body\)\.length !== 1/);
  assert.match(service, /where: \{ shopifyDomain \}/);
  assert.match(service, /data: \{ requireHumanReview \}/);
  assert.match(service, /policy\.enabled \|\| policy\.mode !== 'DEEPL'/);
  assert.match(service, /activeJobs \|\| activeScans/);
});
test('12A live merchant guard is still checked within strict approval, no publisher is introduced', () => {
  assert.match(approval, /tx\.shopSettings\.findUnique/);
  assert.match(approval, /settings\?\.requireHumanReview !== false \|\| settings\.autoPublish !== false/);
  assert.doesNotMatch(approval, /translationsRegister|publishTranslation/);
});
test('12A unknown costs are not displayed as zero; explicit zero and known partial cost remain distinct', () => {
  assert.equal(formatKnownUsageCost({ events: 62, costedEvents: 0, estimatedCostMicrousd: 0 }), '—');
  assert.equal(formatKnownUsageCost({ events: 1, costedEvents: 1, estimatedCostMicrousd: 0 }), '$0.00');
  assert.equal(formatKnownUsageCost({ events: 0, costedEvents: 0, estimatedCostMicrousd: 0 }), '$0.00');
  assert.equal(formatKnownUsageCost({ events: 5, costedEvents: 1, estimatedCostMicrousd: 200000 }), '$0.20');
});

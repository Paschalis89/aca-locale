import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(p, 'utf8');
test('safe policy is tenant scoped and enforced before save', () => {
  const s = read('backend/src/translation-jobs/automation-policy.service.ts');
  assert.match(s, /where: \{ shopifyDomain: domain \}/);
  assert.match(s, /where: \{ shopId \}/);
  assert.match(s, /\['DETECT','DEEPL'\]/);
  assert.match(s, /typeof v.autoApprove !== 'boolean'/);
  assert.match(s, /typeof v.autoPublish !== 'boolean'/);
  assert.match(s, /typeof v.enabled !== 'boolean'/);
});
test('simulation is bounded and does not enqueue jobs or Shopify requests', () => {
  const s = read('backend/src/translation-jobs/automation-policy.service.ts');
  assert.match(s, /take: 501/);
  assert.match(s, /events.slice\(0, 500\)/);
  assert.match(s, /kind: 'STORED_WEBHOOK_EVENTS_ONLY'/);
  const preview = s.slice(s.indexOf('async simulate('), s.indexOf('async history('));
  assert.doesNotMatch(preview, /enqueue\(|admin.graphql\(|translationsRegister\(/);
});
test('11C migration locks scheduler; 11D migration enables detection only', () => {
  const s = read('backend/prisma/migrations/20261212220000_automation_policy_preview/migration.sql');
  assert.match(s, /CHECK \("mode" = 'DETECT' AND "enabled" = false AND "autoApprove" = false AND "autoPublish" = false\)/);
  assert.match(s, /ON DELETE CASCADE/);
  const d=read('backend/prisma/migrations/20261213150000_automation_scheduler/migration.sql');
  assert.match(d, /CHECK \("mode" = 'DETECT' AND "autoApprove" = false AND "autoPublish" = false\)/);
});
test('API routes remain Shopify-token guarded and scope to authenticated shop', () => {
  const c = read('backend/src/translation-jobs/translation-jobs.controller.ts');
  assert.match(c, /@UseGuards\(ShopifyAuthGuard\)/);
  assert.match(c, /@Put\('automation\/policy'\)/);
  assert.match(c, /@Post\('automation\/simulate'\)/);
  assert.match(c, /@Get\('automation\/simulations'\)/);
});
test('UI has save, simulation, and explicitly opted in scheduler controls', () => {
  const s = read('app/routes/app._index.tsx');
  assert.match(s, /void saveAutomationPolicy\(\)/);
  assert.match(s, /void simulateAutomation\(\)/);
  assert.match(s, /automationMode === 'FULL'/);
  assert.match(s, /autoPublish:automationAutoPublish/);
  assert.match(s, /runShopifyAutomation/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('app/routes/app._index.tsx', 'utf8');

test('four automation tabs each render a distinct view', () => {
  for (const id of ['overview','rules','schedule','events']) {
    assert.match(source, new RegExp(`automationView === '${id}'`));
  }
  assert.match(source, /aca-automation-hero-metrics/);
  assert.match(source, /aca-automation-actions-grid/);
  assert.match(source, /aca-automation-summary-row/);
});
test('monitor is sourced from the existing read-only endpoint', () => {
  assert.match(source, /loadAutomationMonitor/);
  assert.match(source, /automationMonitor\?\.events\.total/);
  assert.match(source, /automationMonitor\?\.worker/);
  assert.match(source, /automationMonitor\?\.recentFailures/);
});
test('approval and publication remain preview-only in DeepL translation phase', () => {
  assert.match(source, /automationAutoApprove/);
  assert.match(source, /automationAutoPublish/);
  assert.match(source, /'FULL'/);
  assert.match(source, /non abilitano alcuna operazione Shopify/);
  assert.match(source, /non abilitano alcuna operazione Shopify/);
});
test('scheduler is opt-in and its controls exist in dedicated panel', () => {
  assert.match(source, /setAutomationSchedulerEnabled/);
  assert.match(source, /runShopifyAutomation/);
  assert.match(source, /automationSchedulerEnabled/);
});
test('buttons navigate to existing read-only monitor and scanner rather than fake runs', () => {
  assert.match(source, /onClick=\{\(\) => setActiveTab\('scanner'\)\}/);
  assert.match(source, /onClick=\{\(\) => void loadAutomationMonitor\(\)\}/);
  assert.match(source, /aca-automation-action/);
});
test('responsive CSS uses mobile layout and separate panel composition', () => {
  assert.match(source, /aca-automation-v2 \.aca-automation-steps/);
  assert.match(source, /@media\(max-width:750px\)/);
});

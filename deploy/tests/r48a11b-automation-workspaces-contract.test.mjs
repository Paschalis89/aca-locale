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
test('draft rules and approval and publication remain preview only', () => {
  assert.match(source, /automationAutoApprove/);
  assert.match(source, /automationAutoPublish/);
  assert.match(source, /'FULL'/);
  assert.match(source, /non abilitano alcuna operazione Shopify/);
  assert.match(source, /disattivate in produzione/);
});
test('scheduler activation is disabled and no new mutation endpoint is added', () => {
  assert.match(source, /Attiva scheduler \(non disponibile\)/);
  assert.match(source, /type="button" disabled title=/);
  assert.match(source, /Riconciliazione periodica non implementata/);
  assert.doesNotMatch(source, /fetch\(['"]\/api\/backend\/automation-(?:config|run|schedule)/);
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

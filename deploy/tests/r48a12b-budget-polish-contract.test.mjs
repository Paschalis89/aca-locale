import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../app/routes/app._index.tsx', import.meta.url), 'utf8');
const section = (start, end) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start) + 1));
const pricing = section('  const savePricing =', '  const editPricingRow =');
const saving = section('  const saveAiBudget =', '  const loadUsage =');
const budget = section('{activeTab === "budget" ? (', '</main>');
const modal = section('function BudgetConfirmDialog(', 'function budgetAlertText(');
const alerts = section('function budgetAlertText(', 'function InfoCallout(');
test('12B save actions request confirmation before mutation, preserving version guards', () => {
  for (const [body,kind,version] of [[pricing,'pricing','expectedVersion: pricingVersion'],[saving,'budget','expectedVersion: aiBudget?.version']]) {
    assert.doesNotMatch(body, /window\.(confirm|alert)/);
    assert.ok(body.indexOf(`setBudgetConfirmation({ kind: "${kind}"`) < body.indexOf('method: "PATCH"'));
    assert.match(body, /confirm: async \(\) =>/);
    assert.ok(body.includes(version));
  }
  assert.match(budget, /onCancel=\{\(\) => setBudgetConfirmation\(null\)\}/);
  assert.match(budget, /void confirm\(\)/);
});
test('12B styled modal supports keyboard cancellation and no write on cancel', () => {
  assert.match(modal, /node.showModal\(\)/);
  assert.match(modal, /aria-labelledby/);
  assert.match(modal, /onCancel=\{event => \{ event.preventDefault\(\); onCancel\(\); \}\}/);
  assert.match(modal, /autoFocus onClick=\{onCancel\}/);
  assert.doesNotMatch(modal, /apiCall|PATCH/);
});
test('12B localizes known alert codes and dynamic values, keeping English locale', () => {
  for (const code of ['INCOMPLETE_COST_COVERAGE','PROVIDER_FAILURES','FALLBACK_OBSERVED','BUDGET_OVER_50','BUDGET_OVER_80','BUDGET_OVER_100']) assert.ok(alerts.includes(code));
  assert.match(alerts, /budget.unpricedEvents/);
  assert.match(alerts, /budget.unknownUsageEvents/);
  assert.match(alerts, /language === "en"/);
  assert.match(budget, /budgetAlertText\(alert, aiBudget, language\)/);
  assert.match(budget, /Solo in app/);
});
test('12B budget buttons and pricing guidance use consistent styles and retain explicit zero semantics', () => {
  assert.doesNotMatch(budget, /className="aca-mini-action"/);
  assert.match(budget, /aca-budget-danger/);
  assert.match(budget, /actionKey="save-ai-budget" primary/);
  assert.match(budget, /actionKey="save-usage-pricing" primary/);
  assert.match(budget, /Come compilare le tariffe/);
  assert.match(budget, /A numerical 0 is an explicit zero-dollar rate/);
  assert.match(budget, /pricingDirty \? .*Annulla modifiche/);
});

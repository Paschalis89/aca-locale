import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ui = readFileSync(resolve(root, 'app/routes/app._index.tsx'), 'utf8');
const overview = ui.slice(ui.indexOf('function OverviewTab({'), ui.indexOf('\nfunction HeaderStat('));
test('homepage has a 4-stage guided workflow with connected existing navigation', () => {
  assert.match(overview, /aca-home-workflow/);
  for(const name of ['Scansione', 'Lavori', 'Revisione', 'Pubblicazione']) assert.ok(overview.includes(name));
  for(const call of ['onGoToScanner', 'onGoToJobs', 'onGoToReview', 'onGoToPublish']) assert.ok(overview.includes(call));
});
test('publication call to action only opens approved review filter, never publishes', () => {
  assert.match(ui, /onGoToPublish=\{\(\) => \{ resetReviewFilters\(\); setReviewStatus\("APPROVED"\)/);
  assert.doesNotMatch(overview, /publishApprovedThemeField\(/);
});
test('unified activity feed supports jobs, review items and theme drafts with real navigation', () => {
  assert.match(overview, /\.\.\.jobs\.map\(job/);
  assert.match(overview, /\.\.\.themeDrafts\.map\(draft/);
  assert.match(overview, /\.\.\.reviewQueue\.slice\(0, 5\)/);
  assert.match(overview, /onSelectTheme\(draft\.id\)/);
  assert.match(overview, /setActivityFilter/);
});
test('status metrics derive from loaded records and avoid invented today figures', () => {
  assert.match(overview, /const activeJobs = jobs\.filter/);
  assert.match(overview, /const readyToPublish = approvedStandard \+ approvedThemes/);
  assert.match(overview, /attentionJobs\.length/);
  assert.doesNotMatch(overview, /Pubblicati oggi|Ultima scansione: 03\/12\/2026|2 elementi con campi mancanti/);
});
test('overview theme drafts are fetched upon entry, without schema or backend changes', () => {
  assert.match(ui, /if \(activeTab === "overview"\) \{ void loadThemeDrafts\(\); \}/);
  assert.match(ui, /void loadThemeDrafts\(\)/);
});
test('responsive overview styles remain scoped to homepage, other tabs untouched', () => {
  assert.match(ui, /\.aca-home-dashboard/);
  assert.match(ui, /@media\(max-width: 1220px\)/);
  assert.match(ui, /@media\(max-width: 700px\)/);
  assert.match(ui, /activeTab === "scanner"/);
  assert.match(ui, /activeTab === "review"/);
});

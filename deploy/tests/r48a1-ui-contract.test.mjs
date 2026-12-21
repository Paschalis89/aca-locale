import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const src = readFileSync('app/routes/app._index.tsx', 'utf8');
const slice = (start, end) => {
  const a = src.indexOf(start), b = src.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Missing region: ${start}`);
  return src.slice(a, b);
};
const scannerFilters = slice('<section className="aca-store-content-studio">', '<div className="aca-sc-scope"');
const studioCss = readFileSync('app/lib/store-content-studio.css','utf8');
const coverage = slice('<table className="aca-theme-coverage-table">', '</table>');
const draft = slice('Selezione campi per bozza lavoro', '{themeDraftResult ?');

test('store scanner uses aligned language/type controls without a theme environment selector', () => {
  assert.match(scannerFilters, /Target locale/);
  assert.match(scannerFilters, /Shopify content type/);
  assert.doesNotMatch(scannerFilters, /Ambiente \/ Tema Shopify|setScannerSelectedThemeId/);
  assert.match(studioCss, /aca-sc-config-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(studioCss, /@media\(max-width:650px\)/);
});

test('coverage table has a sixth dedicated Explore column at the far right', () => {
  const heads = [...coverage.matchAll(/<th\b[^>]*>/g)];
  assert.equal(heads.length, 6);
  assert.match(coverage, /<th scope="col"[^>]*>\{language === "it" \? "Esplora" : "Explore"\}<\/th>/);
  assert.ok(coverage.indexOf('"Obsoleti"') < coverage.indexOf('"Esplora"'));
  assert.equal((coverage.match(/<td\b/g) || []).length, 6);
  assert.match(coverage, /<td className="aca-theme-explore-cell"[^>]*>\s*<div className="aca-theme-explore-action">/);
  assert.match(src, /\.aca-theme-coverage-table \{[^}]*table-layout: fixed/);
});

test('resource identity and open-field callback remain intact', () => {
  assert.match(coverage, /<code className="aca-theme-resource-id" title=\{item.resourceId\}>\{item.resourceId\}<\/code>/);
  assert.match(coverage, /actionKey=\{`explore-theme-\$\{item.resourceId\}`\}/);
  assert.match(coverage, /setThemeSelectedFieldKeys\(\[\]\)/);
  assert.match(coverage, /loadThemeResourcePreview\(item.resourceId, 1, "", "ALL"\)/);
  assert.match(src, /\.aca-theme-coverage-table th:nth-child\(n\+2\):nth-child\(-n\+5\)/);
});

test('draft heading and descriptive copy have no release label', () => {
  assert.doesNotMatch(src, /R4\.7A — Selezione preparatoria/);
  assert.match(draft, /I file, gli URL, i riferimenti tecnici/);
  assert.match(draft, /Nessuna traduzione o pubblicazione viene avviata/);
  assert.match(draft, /themeSelectionSummary\(themeResourcePreview.fields, themeSelectedFieldKeys\)/);
});

test('clear selection uses shared secondary button and preserves disabled semantics', () => {
  assert.match(draft, /className="aca-theme-draft-actions"/);
  assert.match(draft, /className="aca-btn"\s*disabled=\{themeSelectedFieldKeys.length === 0\}\s*onClick=\{\(\) => setThemeSelectedFieldKeys\(\[\]\)\}/);
  assert.match(draft, /label=\{language === "it" \? "Crea bozza lavoro"/);
  assert.match(draft, /disabled=\{themeSelectedFieldKeys.length === 0 \|\| themeResourceLoading\}/);
  assert.match(draft, /onClick=\{\(\) => void createThemeDraft\(\)\}/);
});

test('UI-only patch keeps normal review and translation routes', () => {
  assert.match(src, /translateThemeDraftNext\(draft.id\)/);
  assert.match(src, /reviewThemeDraftField\(selectedThemeReview\.draft\.id, selectedThemeReview\.field\.key, "APPROVE"\)/);
  assert.doesNotMatch(coverage, /publishTheme|publication\/confirm|translateThemeDraftNext/);
});

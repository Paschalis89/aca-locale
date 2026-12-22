import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = readFileSync(resolve(root, 'app/routes/app._index.tsx'), 'utf8');
const scanner = source.slice(source.indexOf('{activeTab === "scanner" && scannerMode==="STORE" ? ('), source.indexOf('{activeTab === "jobs" ? ('));

test('Explore table header and action are centered in matching dedicated cells', () => {
  assert.match(scanner, /<th scope="col" className="aca-theme-explore-cell" style=\{\{ \.\.\.tableHeadCellStyle, textAlign: "center" \}\}>/);
  assert.match(scanner, /<td className="aca-theme-explore-cell" style=\{\{ \.\.\.tableBodyCellStyle, textAlign: "center" \}\}>/);
  assert.match(source, /\.aca-theme-coverage-table \.aca-theme-explore-cell \{ text-align: center; vertical-align: middle; \}/);
  assert.match(scanner, /onClick=\{\(\) => \{\s*setThemeFieldSearch\(""\)/);
});
test('Theme audit uses Shopify locales including not published languages', () => {
  const start = scanner.indexOf('<Field label={language === "it" ? "Lingua da verificare"');
  const end = scanner.indexOf('<div className="aca-field-action">', start);
  assert.ok(start !== -1 && end > start);
  const localeField = scanner.slice(start, end);
  assert.match(localeField, /<select/);
  assert.doesNotMatch(localeField, /<input/);
  assert.match(localeField, /scannerLocales\?\.map/);
  assert.match(localeField, /item\.published/);
  assert.match(localeField, /Non pubblicata/);
  assert.match(localeField, /setThemeResourcePreview\(null\)/);
  assert.match(localeField, /setThemeDiagnosticLocale/);
  assert.doesNotMatch(localeField,/setScannerLocale|setScannerResult/);
});
test('Shop-wide scan clarifies it is Shopify content; theme category is separate', () => {
  assert.match(scanner, /Tipo contenuto Shopify/);
  assert.match(scanner, /Categoria di risorse del tema/);
  assert.match(source, /ONLINE_STORE_THEME_JSON_TEMPLATE/);
});
test('Translation field preview has semantic statuses, split comparison and technical disclosure', () => {
  assert.match(scanner, /<article key=\{field\.key\} className=\{`aca-theme-field-card/);
  assert.match(scanner, /Tradotto su Shopify/);
  assert.match(scanner, /Da aggiornare/);
  assert.match(scanner, /Nessuna traduzione/);
  assert.match(scanner, /aca-theme-field-grid/);
  assert.match(scanner, /Traduzione attuale su Shopify/);
  assert.match(scanner, /<details className="aca-theme-field-technical">/);
  assert.match(scanner, /field\.digest/);
});
test('Scanner remains read-only for existing translations and preserves draft selection workflow', () => {
  const start = scanner.indexOf('{themeResourcePreview.fields.map((field) => (');
  const end = scanner.indexOf('{themeResourcePreview.fields.length === 0', start);
  const cards = scanner.slice(start, end);
  assert.ok(start !== -1 && end > start);
  assert.doesNotMatch(cards, /type="checkbox"|setThemeSelectedFieldKeys|onClick=|translationRegister|translate-next/);
  const studio=readFileSync(resolve(root,'app/lib/theme-studio.tsx'),'utf8');
  assert.match(studio,/eligibleThemeField\(f\)/);
  assert.match(studio,/onClick=\{\(\)=>void create\(\)\}/);
  assert.doesNotMatch(scanner,/createThemeDraft\(/);
  assert.match(cards, /questa anteprima è in sola lettura/);
});
test('Cards have responsive comparison layout and legible status palette', () => {
  assert.match(source, /\.aca-theme-field-grid \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(source, /@media \(max-width: 740px\) \{ \.aca-theme-field-grid \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(source, /\.aca-theme-field-status-translated/);
  assert.match(source, /\.aca-theme-field-status-outdated/);
  assert.match(source, /\.aca-theme-field-status-missing/);
});

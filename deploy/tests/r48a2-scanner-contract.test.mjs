import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = readFileSync(resolve(root, 'app/routes/app._index.tsx'), 'utf8');
const scanner = source.slice(source.indexOf('{activeTab === "scanner" && scannerMode==="STORE" ? ('), source.indexOf('{activeTab === "jobs" ? ('));

test('Theme list is fetched on entering Scanner, Settings or Automations without changing a permission', () => {
  assert.match(source, /\(activeTab === "settings" \|\| activeTab === "scanner" \|\| activeTab === "automations"\)[^}]*loadShopifyThemeInventory/s);
  assert.match(scanner, /shopifyThemes\?\.access === "AVAILABLE" \? shopifyThemes\.themes\.map/);
  assert.match(scanner, /shopifyThemes\?\.access === "SCOPE_REQUIRED"/);
  assert.match(scanner, /read_themes/);
  assert.match(scanner, /Ricarica temi/);
  assert.match(scanner, /setScannerSelectedThemeId\(id\)/);
  assert.match(scanner, /Inventario tecnico file del tema/);
});
test('Locale options are fetched read-only from Shopify including unpublished locales', () => {
  assert.match(source, /apiCall\("\/api\/shopify\/locales", \{\}, false\)/);
  assert.match(source, /setScannerLocales\(locales\)/);
  assert.match(source, /\(activeTab === "scanner" \|\| activeTab === "settings"\) && !scannerLocales/);
  const localeStart = scanner.indexOf('<Field label={uiTranslate("Target locale", language)}>');
  const localeField = scanner.slice(localeStart, scanner.indexOf('</Field>', localeStart));
  assert.match(localeField, /<select/);
  assert.doesNotMatch(localeField, /<input/);
  assert.match(localeField, /scannerLocales\?\.filter\(item=>!item.primary\).map/);
  assert.match(localeField, /item\.published/);
  assert.match(localeField, /Non pubblicata/);
  assert.match(localeField, /setScannerResult\(null\)/);
});
test('All four numeric columns have matching fixed centered styles for header and body', () => {
  for (const [label, key] of [['Campi','fields'], ['Tradotti','translated'], ['Mancanti','missing'], ['Obsoleti','outdated']]) {
    assert.match(scanner, new RegExp(`<th scope="col" className="aca-theme-count-cell" style=\\{\\{ \\.\\.\\.tableHeadCellStyle, textAlign: "center" \\}\\}>\\{language === "it" \\? "${label}"`));
    assert.match(scanner, new RegExp(`<td className="aca-theme-count-cell" style=\\{\\{ \\.\\.\\.tableBodyCellStyle, textAlign: "center" \\}\\}>\\{item\\.${key}\\}`));
  }
  assert.match(source, /\.aca-theme-coverage-table \.aca-theme-count-cell \{ text-align: center; font-variant-numeric: tabular-nums/);
});
test('No automatic translation, publication, or schema update in the R4.8A.2 scanner change', () => {
  const loader = source.slice(source.indexOf('const loadScannerLocales = async'), source.indexOf('const loadMarketSnapshot = async'));
  assert.doesNotMatch(loader, /method:\s*["']POST|translate|publish|backend\/translation/);
  assert.match(scanner, /scanSelectedTheme/);
  assert.match(scanner, /loadThemeResourcePreview\(item\.resourceId/);
});

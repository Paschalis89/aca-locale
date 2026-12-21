import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const src = readFileSync("app/routes/app._index.tsx", "utf8");
const segment = (a, b) => {
  const start = src.indexOf(a);
  const end = src.indexOf(b, start + a.length);
  assert.ok(start >= 0 && end > start);
  return src.slice(start, end);
};
const scanner = segment('{activeTab === "scanner" && scannerMode==="STORE" ? (\n          <div className="aca-scan-journey"', '{activeTab === "scanner" && scannerMode==="STORE" ? (\n          <div className="aca-scan-next"');

test("four workflow steps are accessible and navigate, without executing translation", () => {
  assert.match(scanner, /aca-scan-journey/);
  for (const label of ["Scansione", "Lavori", "Revisione", "Pubblicazione"]) assert.ok(scanner.includes(label));
  assert.match(scanner, /setActiveTab\(step.id\)/);
  assert.match(scanner, /setReviewStatus\("APPROVED"\)/);
  assert.doesNotMatch(scanner.split('</button>')[0], /translationsRegister|publishApprovedThemeField|scanStore\(/);
});
test("scanner has explicit configuration and result sections", () => {
  assert.match(scanner, /1\. Configura la scansione/);
  assert.match(scanner, /2\. Risultato scansione/);
  assert.match(scanner, /aca-scanner-controls/);
  assert.match(src, /aca-scanner-workspace \.aca-scanner-controls/);
});
test("safe QA mode remains default and requires an explicit product ID", () => {
  assert.match(src, /useState\(true\)/);
  assert.match(scanner, /targetedProductScan/);
  assert.match(scanner, /setTargetedProductScan\(true\)/);
  assert.match(scanner, /setTargetedProductScan\(false\)/);
  assert.match(scanner, /scannerProductId/);
  assert.match(src, /if \(targetedProductScan && \(!productId \|\| scannerResourceType !== "PRODUCT"\)\)/);
});
test("scan action is preserved and does not publish", () => {
  assert.match(scanner, /onClick=\{scannerEnvironment === "THEME" \? scanSelectedTheme : scanStore\}/);
  assert.match(scanner, /actionKey=\{scannerEnvironment === "THEME" \? "scan-theme-files" : "scan-store"\}/);
  assert.match(scanner, /Non crea lavori né pubblica traduzioni/);
});
test("theme inventory remains independent and read only", () => {
  assert.match(src, /Esplora i temi Shopify · analisi separata/);
  assert.match(src, /onClick=\{auditThemeCoverage\}/);
  assert.match(src, /onClick=\{\(\) => setActiveTab\("settings"\)\}/);
});
test("scanner styling is mobile responsive and scoped", () => {
  assert.match(src, /\.aca-scan-journey-item\.is-current/);
  assert.match(src, /@media \(max-width: 760px\) \{ \.aca-scan-journey/);
  assert.match(src, /\.aca-scanner-workspace/);
});

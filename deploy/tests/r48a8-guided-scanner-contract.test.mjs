import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const src = readFileSync("app/routes/app._index.tsx", "utf8");
const scanner = src.slice(src.indexOf('<section className="aca-store-content-studio">'),src.indexOf('Inventario tecnico file del tema'));
const css=readFileSync("app/lib/store-content-studio.css","utf8");
const nav=readFileSync("app/lib/workspace-navigation-domain.ts","utf8");
test("workflow navigation remains accessible via the sidebar without obsolete stepper", () => {
  for (const label of ["Scansione negozio","Lavori","Revisione","Pubblicazioni"]) assert.ok(nav.includes(label));
  assert.doesNotMatch(scanner,/aca-scan-journey|aca-layout-two/);
});
test("scanner is one page with results conditional on matching completed scan", () => {
  assert.match(scanner,/aca-sc-config-grid/);
  assert.match(scanner,/showingScan&&scannerResult\?\.summary&&<>/);
  assert.match(scanner,/<StoreContentResults/);
  assert.doesNotMatch(scanner,/EmptyState|scannerEnvironment/);
});
test("safe QA mode remains default and requires an explicit product ID", () => {
  assert.match(src,/\[targetedProductScan, setTargetedProductScan\] = useState\(true\)/);
  assert.match(scanner,/setTargetedProductScan\(true\)/);
  assert.match(scanner,/setTargetedProductScan\(false\)/);
  assert.match(scanner,/scannerProductId/);
  assert.match(src,/if \(targetedProductScan && \(!productId \|\| scannerResourceType !== "PRODUCT"\)\)/);
});
test("scan action is preserved and does not publish",()=>{
  assert.match(scanner,/onClick=\{\(\)=>void scanStore\(\)\}/);
  assert.match(scanner,/actionKey="scan-store"/);
  assert.match(scanner,/Non crea lavori né pubblica traduzioni/);
});
test("theme inventory remains independent and read only", () => {
  assert.match(src,/Esplorazione globale dei temi/);
  assert.match(src,/onClick=\{auditThemeCoverage\}/);
  assert.match(src,/onClick=\{scanSelectedTheme\}/);
});
test("scanner styling is mobile responsive and scoped",()=>{
  assert.match(css,/\.aca-store-content-studio/);
  assert.match(css,/@media\(max-width:650px\)/);
});

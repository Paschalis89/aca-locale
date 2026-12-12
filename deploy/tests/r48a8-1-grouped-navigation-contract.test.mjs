import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const source = readFileSync("app/routes/app._index.tsx", "utf8");
const nav = source.slice(source.indexOf('<nav className="aca-grouped-navigation"'), source.indexOf('</nav>', source.indexOf('<nav className="aca-grouped-navigation"')));

test("main menu groups the same existing sections", () => {
  assert.match(nav, /Flusso traduzioni/);
  assert.match(nav, /Ottimizzazione/);
  assert.match(nav, /Sistema/);
  for (const id of ["overview", "scanner", "jobs", "review", "seo", "markets", "ai-core", "glossary", "usage", "operations", "settings"]) {
    assert.match(nav, new RegExp('"' + id + '"'));
  }
  assert.doesNotMatch(nav, /"publish"/);
});
test("grouped menu preserves functional navigation and review count", () => {
  assert.match(nav, /setActiveTab\(tab\.id\)/);
  assert.match(nav, /aria-current/);
  assert.match(nav, /aca-tab-count/);
  assert.doesNotMatch(nav, /scanStore\(|publishApprovedThemeField\(|translationsRegister/);
});
test("responsive styling and bilingual section titles exist", () => {
  assert.match(source, /\.aca-grouped-navigation/);
  assert.match(source, /\.aca-nav-group-title/);
  assert.match(source, /Translation workflow/);
  assert.match(source, /Optimization/);
  assert.match(source, /@media \(max-width: 760px\)/);
});

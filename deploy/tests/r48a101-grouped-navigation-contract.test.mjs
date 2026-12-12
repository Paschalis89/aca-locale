import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync("app/routes/app._index.tsx", "utf8");
test("menu groups match ACA navigation plan", () => {
 assert.match(src, /ids: \["overview", "scanner", "jobs", "review"\]/);
 assert.match(src, /ids: \["seo", "automations", "glossary"\]/);
 assert.match(src, /ids: \["markets", "ai-core", "usage", "operations", "settings"\]/);
 assert.doesNotMatch(src, /ids: \["seo", "markets"\]/);
});
test("automation workspace remains available and does not enqueue translations", () => {
 assert.match(src, /activeTab === "automations"/);
 assert.match(src, /loadAutomationMonitor\(\)/);
 assert.match(src, /Salva configurazione \(non disponibile\)/);
});

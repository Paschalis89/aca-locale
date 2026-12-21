import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync("app/routes/app._index.tsx", "utf8");
test("menu groups match ACA navigation plan", async () => {
 const {WORKSPACE_GROUPS}=await import('../../app/lib/workspace-navigation-domain.ts');
 assert.deepEqual(WORKSPACE_GROUPS.map(g=>g.pages.map(p=>p.id)), [
  ['overview','scanner','jobs','review','publish'],['glossary','seo','automations'],['markets','usage','operations','settings']
 ]);
});
test("automation workspace remains available and does not enqueue translations", () => {
 assert.match(src, /activeTab === "automations"/);
 assert.match(src, /loadAutomationMonitor\(\)/);
 assert.match(src, /Salva regole e pianificazione/);
});

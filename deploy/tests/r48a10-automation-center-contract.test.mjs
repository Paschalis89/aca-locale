import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../app/routes/app._index.tsx"), "utf8");
test("optimization navigation shows Automazioni", () => {
 assert.match(src, /\| "automations";/);
 const nav = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../app/lib/workspace-navigation-domain.ts"), "utf8");
 assert.match(nav, /Ottimizzazione[\s\S]*id:"automations"/);
 assert.match(src, /activeTab === "automations"/);
});
test("automation monitor is no longer loaded on Jobs", () => {
 assert.match(src, /if \(activeTab === "jobs"\) \{ void loadThemeDrafts\(\); \}/);
 assert.match(src, /if \(activeTab === "automations"\) \{ void loadAutomationMonitor\(\); void loadAutomationPolicy\(\); \}/);
 assert.doesNotMatch(src, /aca-guided-jobs-automation"/);
});
test("historical snapshot is read only and existing backend API remains", () => {
 assert.match(src, /translation-automation-monitor/);
 assert.match(src, /Scheduler attivo/);
 assert.match(src, /automationMonitor\?\.events\.total/);
 assert.match(src, /automationMonitor\?\.automaticJobs\.total/);
});
test("new detection scheduler is scoped to explicit opt in", () => {
 assert.match(src, /Salva regole e pianificazione/);
 assert.match(src, /automationSchedulerEnabled/);
 assert.match(src, /Pubblicazione automatica \(11G\)/);
 assert.doesNotMatch(src, /method:.*POST[^\n]*auto-publish/);
});
test("filters and activity are non-destructive; work link opens Jobs", () => {
 assert.match(src, /setAutomationScope\('ALL'\)/);
 assert.match(src, /setAutomationTypes\(prev =>/);
 assert.match(src, /setAutomationView\('events'\)/);
 assert.match(src, /setActiveTab\('jobs'\)/);
});
test("automation center is bilingual and responsive", () => {
 assert.match(src, /Automation center/);
 assert.match(src, /Centro automazioni/);
 assert.match(src, /aca-automation-new-hero/);
});

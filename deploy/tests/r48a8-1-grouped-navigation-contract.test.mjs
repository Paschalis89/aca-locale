import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { WORKSPACE_GROUPS, currentWorkspacePage } from "../../app/lib/workspace-navigation-domain.ts";
const source = readFileSync("app/routes/app._index.tsx", "utf8");
const nav = readFileSync("app/lib/workspace-navigation.tsx", "utf8");
const css = readFileSync("app/lib/workspace-navigation.css", "utf8");

test("main menu groups the same existing sections, plus publications", () => {
  assert.deepEqual(WORKSPACE_GROUPS.map(g=>g.it),["Flusso traduzioni","Ottimizzazione","Sistema"]);
  const ids=WORKSPACE_GROUPS.flatMap(g=>g.pages.map(p=>p.id));
  for (const id of ["overview","scanner","jobs","review","publish","seo","markets","glossary","usage","operations","settings","automations"]) assert.ok(ids.includes(id));
  assert.equal(currentWorkspacePage("budget","ALL"),"usage");
  assert.equal(currentWorkspacePage("ai-core","ALL"),"settings");
  assert.equal(currentWorkspacePage("review","APPROVED"),"publish");
  assert.match(source,/contextAction\("budget","Budget"/);
  assert.match(source,/contextAction\("ai-core","ACA AI Core"/);
});
test("grouped menu preserves functional navigation and review count", () => {
  assert.match(nav,/onNavigate\(p.id\)/);
  assert.match(nav,/aria-current/);
  assert.match(nav,/aca-tab-count/);
  assert.match(source,/onNavigate=\{navigateWorkspace\}/);
  assert.match(source,/if\(page==="publish"\)\{chooseReviewStatusNow\("APPROVED",true\);return;/);
  assert.doesNotMatch(nav,/scanStore\(|publishApprovedThemeField\(|translationsRegister/);
});
test("responsive sidebar styling and bilingual section titles exist", () => {
  assert.match(css,/\.aca-workspace-navigation/);
  assert.match(css,/\.aca-workspace-nav-title/);
  assert.deepEqual(WORKSPACE_GROUPS.map(g=>g.en),["Translation workflow","Optimization","System"]);
  assert.match(css,/@media\(max-width:680px\)/);
});

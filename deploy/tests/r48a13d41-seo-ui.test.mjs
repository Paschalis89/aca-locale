import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
const read=p=>file(p,'utf8');
test('13D.4.1 SEO has one localized page heading and preserves the navigation',()=>{
 const route=read('app/routes/app._index.tsx'),studio=read('app/lib/seo-studio.tsx');
 assert.match(route,/activeTab!=="seo"&&<WorkspaceHeading/);
 assert.match(studio,/<h1>\{t\("SEO internazionale","International SEO"\)\}<\/h1>/);
 assert.doesNotMatch(studio,/<h[12]>\{t\("Studio SEO"/);
 assert.match(studio,/className="seo-nav"/);
 assert.match(studio,/setRefresh\(n=>n\+1\)/);
});
test('13D.4.1 scan data distinguishes recorded dates, loading, missing data and password protection',()=>{
 const studio=read('app/lib/seo-studio.tsx'),audit=read('app/lib/seo-audit.tsx');
 assert.match(studio,/recordedDateRange\(rows\)/);
 for(const label of ['Dati acquisiti da Shopify Admin','Campi rilevati dal','Campi rilevati il','Caricamento delle rilevazioni salvate','Rilevazioni non disponibili','Nessuna rilevazione SEO salvata','non una verifica del sito pubblico','negozio protetto da password'])assert.ok(studio.includes(label),label);
 assert.match(audit,/Se il negozio è protetto da password, le pagine protette risultano non verificabili/);
 assert.match(audit,/PASSWORD_PAGE/);
});
test('13D.4.1 each action plan spans the available width; clusters and opportunities retain responsive columns',()=>{
 const css=read('app/lib/seo-keyword.css'),ui=read('app/lib/seo-keyword.tsx');
 assert.match(css,/\.kw-proposals\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.kw-strategy-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/max-width:1020px\).*\.kw-workspace,\.kw-proposals,\.kw-strategy-grid\{grid-template-columns:1fr\}/);
 assert.match(ui,/kw-proposals aca-13d41-action-plan/);
 assert.match(ui,/kw-plan-reason/);
 assert.match(ui,/kw-plan-action/);
 assert.match(ui,/activeRun\.current/);
 assert.match(ui,/onClick=\{\(\)=>apply\(activeRun\)\}/);
 assert.match(ui,/r.selection.length===1/);
});

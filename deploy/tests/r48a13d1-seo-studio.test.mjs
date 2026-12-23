import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
const ui=file('app/lib/seo-studio.tsx','utf8');
test('13D.1 groups matching results while preserving the recorded sibling fields',()=>{
 assert.match(ui,/groupSeoResources\(rows,resultRows\)/);
 assert.match(ui,/focusedGroup.fields.map/);
 assert.match(ui,/currentPage.map\(g=>/);
 assert.match(ui,/g.matched.length===g.fields.length/);
});
test('13D.1 has actionable overview, grouped contents and local laboratory',()=>{
 assert.match(ui,/aca-13d1-seo-overview/);
 assert.match(ui,/aca-13d1-seo-resource/);
 assert.match(ui,/aca-13d1-seo-detail/);
 assert.match(ui,/aca-13d1-seo-lab/);
 assert.match(ui,/showResults\(k.status\)/);
 assert.match(ui,/showResults\("ALL",k\)/);
 assert.match(ui,/setTab\("lab"\)/);
});
test('13D.1 discloses sample limitations and does not fetch or fabricate SEO metrics',()=>{
 assert.match(ui,/recordedDateRange\(rows\)/);
 assert.match(ui,/snapshot\?\.truncated/);
 assert.match(ui,/non una verifica del sito pubblico/);
 assert.match(ui,/Non verifica indicizzazione, canonical, hreflang/);
 assert.match(ui,/controller.abort\(\)/);
 assert.match(ui,/ScanLoading/);
 assert.doesNotMatch(ui,/method:\s*["'](?:POST|PUT|DELETE|PATCH)|fetch\(|translationsRegister|publishApproved|api\/ai\//);
 assert.equal((ui.match(/\/api\/backend\/seo-studio/g)||[]).length,1);
});
test('13D.1 uses exact existing item for review and leaves laboratory transient',()=>{
 assert.match(ui,/onReview\(focused.candidate!.jobId,focused.candidate!.id,focused.candidate!.status\)/);
 assert.match(ui,/setDraft\(null\)/);
 assert.match(ui,/draftRow=rows.find\(r=>r.id===draft\?\.from\)/);
 assert.match(ui,/draft.from&&draft.locale===activeLocale/);
 assert.doesNotMatch(ui,/localStorage|sessionStorage|saveDraft/);
});

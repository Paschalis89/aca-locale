import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');

test('12X.1 store job resource header uses the shared preview disclosure in both active and archived detail',()=>{
  const ui=read('app/routes/app._index.tsx');
  const css=read('app/lib/jobs-workspace.css');
  assert.match(ui,/className="aca-jx-resource-head aca-jx-resource-head-store"/);
  assert.match(ui,/<ResourceLinks it=\{language==="it"\} read=\{apiCall\} gid=\{group.resourceId\} locale=\{selectedJob.targetLocale\} compact\/>/);
  assert.match(css,/\.aca-jx-resource-head-store\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
  assert.match(css,/\.aca-jx-resource-head-store>\.aca-sc-resource-links\{display:contents\}/);
  assert.match(css,/\.aca-jx-resource-head-store \.aca-sc-preview-panel\{grid-column:1\/-1;width:100%/);
  assert.match(css,/height:40px;min-height:40px;width:152px;min-width:152px/);
});
test('12X.1 empty results explain the issue but retain refresh, close and original locale links',()=>{
  const ui=read('app/lib/scan-availability.tsx');
  assert.match(ui,/aria-expanded=\{previewOpen\} aria-controls=\{panelId\} onClick=\{toggle\}/);
  assert.match(ui,/previewOpen&&<div id=\{panelId\}/);
  assert.match(ui,/disabled=\{loading\} onClick=\{\(\)=>void load\(\)\}/);
  assert.match(ui,/previewButton.current\?\.focus\(\)/);
  assert.match(ui,/group.links.map\(link=>/);
  assert.match(ui,/!groups.some\(group=>group.locale===locale\)&&<p role="status"[^>]+>\{previewUnavailableMessage\(current.reason,it\)\}/);
  assert.match(ui,/setResults\(\{ key, links: data.links, reason:/);
  assert.match(ui,/role="alert"/);
  assert.match(ui,/Aggiorna anteprima/);
});
test('12X.1 live resource-link endpoint remains authenticated, read-only, scoped by resource and locale',()=>{
  const api=read('app/routes/api.shopify.resource-links.ts');
  assert.match(api,/authenticate.admin\(request\)/);
  assert.match(api,/query AcaResourceLinks/);
  assert.match(api,/onlineStoreUrl/);
  assert.match(api,/variables: \{ id, locale, withMarkets \}/);
  assert.match(api,/send\(resolveStorefrontPreview\(result.data, id, locale\)\)/);
  assert.match(api,/"Cache-Control": "private, no-store"/);
  assert.match(api,/send\(\{ links: \[\], reason: null \}, 502\)/);
  assert.doesNotMatch(api,/\bmutation\b|\barchived\b|\bjobId\b|export async function action/);
});

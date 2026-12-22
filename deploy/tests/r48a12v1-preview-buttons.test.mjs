import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('12V.1 applies the same height and width to the store field action, links and buttons',()=>{
  const css=read('app/lib/store-content-studio.css');
  assert.match(css,/\.aca-store-content-studio \.aca-sc-row-main > \.aca-btn,\s*\.aca-store-content-studio \.aca-sc-resource-actions > \.aca-btn\{/);
  assert.match(css,/box-sizing:border-box;display:inline-flex/);
  assert.match(css,/height:40px;min-height:40px;width:152px;min-width:152px/);
});
test('12V.1 preview disclosure is scoped to the store studio and keeps actions stable',()=>{
  const ui=read('app/lib/scan-availability.tsx');
  const studio=read('app/lib/store-content-studio.tsx');
  assert.match(ui,/compact = false/);
  assert.match(ui,/if\(compact&&!theme\)/);
  assert.match(ui,/aria-expanded=\{previewOpen\}/);
  assert.match(ui,/groupStorePreviews\(current\?\.links\?\?\[\],id\)/);
  assert.match(ui,/if\(!current\|\|current.error\)void load\(\)/);
  assert.match(ui,/setPreviewKey\(null\)/);
  assert.match(ui,/href=\{link.url\}/);
  assert.match(studio,/<ResourceLinks gid=\{resource.gid\}[^>]* compact\/>/);
  assert.match(ui,/previewUnavailableMessage\(current.reason,it\)/);
  assert.match(read("app/lib/resource-destinations.ts"),/public preview for the selected language/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const service=read('backend/src/translation-jobs/workspace-lifecycle.service.ts');
const ui=read('app/routes/app._index.tsx');
test('archive and restore are shop-scoped local audit events, not deletion or publication',()=>{
  assert.match(read('backend/src/translation-jobs/workspace-lifecycle.controller.ts'),/@UseGuards\(ShopifyAuthGuard\)/);
  assert.match(service,/translationWorkspaceEvent.create/);
  assert.match(service,/shopId: shop.id, kind: target, workId/);
  assert.doesNotMatch(service,/\.delete(?:Many)?\(|translationsRegister|publishApproved|\.enqueue\(/);
  assert.match(read('backend/prisma/migrations/20261221130000_translation_workspace/migration.sql'),/CREATE TABLE "TranslationWorkspaceEvent"/);
});
test('standard and theme discard use guarded state transitions and never affect a published field',()=>{
  assert.match(service,/lockTranslationScope\(tx, shop.id, work.targetLocale\)/);
  assert.match(service,/approvedAt: null, publishedAt: null, updatedAt: item.updatedAt/);
  assert.match(service,/updatedAt: draft.updatedAt, status: draft.status/);
  assert.match(service,/itemStatus: 'DISCARDED'/);
  assert.match(service,/status: 'REJECTED'/);
  assert.match(read('backend/src/translation-jobs/theme-draft-translation.service.ts'),/f.itemStatus !== 'DISCARDED'/);
  assert.match(read('app/routes/api.shopify.theme-drafts.ts'),/"PUBLISHED", "DISCARDED"/);
  assert.match(read('backend/src/translation-human-review/translation-human-review.service.ts'),/status: item.status,\s*updatedAt: item.updatedAt,\s*approvedAt: null,\s*publishedAt: null/);
});
test('job detail uses exact identity independent of filters and preserves explicit review destinations',()=>{
  assert.match(ui,/jobs.find\(job=>job.id===selectedJobId\)/);
  assert.match(ui,/themeDrafts.find\(draft=>draft.id===selectedThemeDraftId\)/);
  assert.match(ui,/openStandardReview\(id,undefined,status\):openThemeReview\(id,status\)/);
  assert.match(ui,/isArchived\(entry.kind,entry.id\)/);
  assert.match(ui,/kind==="THEME"\)\.map\(\(\{status,count\}\)/);
  assert.match(ui,/reviewStatus === "REJECTED" && field.itemStatus === "DISCARDED"/);
  assert.match(ui,/Raggruppa per contenuto \(pagina corrente\)/);
});

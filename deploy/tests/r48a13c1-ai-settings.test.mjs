import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
test('13C.1 migration only adds three disabled opt-ins',()=>{
  const sql=read('backend/prisma/migrations/20261223120000_ai_review_settings_studio/migration.sql');
  assert.match(sql,/ALTER TABLE "ShopSettings"/);
  for(const key of ['enableThemeAiReview','aiReviewOnOpen','deeplQuotaFallback']) assert.ok(sql.includes('ADD COLUMN "'+key+'" BOOLEAN NOT NULL DEFAULT FALSE'));
  assert.doesNotMatch(sql,/UPDATE|DELETE|DROP|TRUNCATE/i);
});
test('13C.1 automatic theme AI remains a revision-specific, tenant-scoped suggestion',()=>{
  const source=read('backend/src/translation-jobs/theme-ai-review.service.ts');
  for(const key of ['enableThemeAiReview','aiReviewOnOpen','aiAutoAttemptRevision','aiReviewClaimAt','updatedAt:claimAt','checkCorrection','rulesChanged']) assert.ok(source.includes(key));
  assert.doesNotMatch(source,/translationsRegister|publishTranslation|item\.translatedValue\s*=/);
});
test('13C.1 explicit quota fallback is restricted to manual jobs',()=>{
  const source=read('backend/src/translation-engine/translation-executor.service.ts');
  for(const key of ['DeepLQuotaExceededError','deeplQuotaFallback',"job.origin!=='MANUAL'",'job.automationKey','stopForQuota']) assert.ok(source.includes(key));
});
test('13C.1 workspace preserves both manual and automatic review actions',()=>{
  const ui=read('app/routes/app._index.tsx');
  for(const key of ['aca-13c1-tabs','aca-13c1-provider','aca-13c1-suggestion','aca-13c1-quota','Usa suggerimento IA','Mantieni traduzione','Riesegui analisi IA','Nota di revisione']) assert.ok(ui.includes(key));
});

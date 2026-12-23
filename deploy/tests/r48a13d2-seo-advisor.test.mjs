import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
const ui=file('app/lib/seo-studio.tsx','utf8'), parent=file('app/routes/app._index.tsx','utf8');
const route=file('app/routes/api.shopify.seo-resource-scan.ts','utf8'), advisor=file('backend/src/translation-jobs/seo-advisor.service.ts','utf8');
test('SEO resource action passes exact GID and language, never global fallback',()=>{
 assert.match(ui,/onScan\(\{gid:focused.gid,resourceType:focused.resourceType,locale:activeLocale/);
 assert.match(parent,/setScannerProductId\(target.gid\)/);
 assert.match(parent,/matchesSeoScan\(exact,data\)/);
 assert.match(parent,/if\(scanPinnedRef.current\)\{setScanSnapshotReady\(true\);return;\}/);
 assert.match(route,/completeScan:false,scopedResourceId:gid,resources:\[\{resourceId:gid/);
 assert.doesNotMatch(route,/fetchAllTranslationResources|fetchTranslationPage|translationsRegister|scan-snapshot/);
 assert.match(route,/l.locale===locale&&l.primary===false/);
});
test('SEO advice requires explicit usage consent, exact fingerprint and attempt, and has bounded usage',()=>{
 assert.match(advisor,/confirmProviderUsage!==true/);
 assert.match(advisor,/c.fingerprint!==body.fingerprint/);
 assert.match(advisor,/previousAttemptId/);
 assert.match(advisor,/pg_advisory_xact_lock/);
 assert.match(advisor,/maxRetries:0/);
 assert.match(advisor,/SEO_AI_RATE_LIMIT/);
 assert.match(advisor,/SEO_OPTIMIZATION/);
 assert.match(advisor,/resolveRulesForText/);
 assert.match(advisor,/validator.validate/);
 assert.doesNotMatch(advisor,/translationJob\.create|translationJobItem\.update|translationsRegister|publishApproved|translationState\.update/);
});
test('saved analyses reused read-only; suggestions are manually used only when still current and validated',()=>{
 const panel=file('app/lib/seo-advisor.tsx','utf8');
 assert.match(panel,/confirmProviderUsage:true/);
 assert.match(panel,/a.current&&matches&&a.report.validation.passed/);
 assert.match(panel,/ScanLoading/);
 assert.match(panel,/await confirm\(/);
});

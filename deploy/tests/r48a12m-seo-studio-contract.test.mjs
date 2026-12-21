import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
const r=p=>file(p,'utf8');
test('SEO studio endpoint is guarded and read-only with a bounded persisted scan scope',()=>{
 const service=r('backend/src/translation-jobs/seo-studio.service.ts'),controller=r('backend/src/translation-jobs/seo-studio.controller.ts');
 assert.match(controller,/@UseGuards\(ShopifyAuthGuard\)/);
 assert.match(controller,/this.seo.snapshot\(shop.shopDomain,locale\)/);
 assert.doesNotMatch(controller,/@Post|@Delete|@Patch|@Put/);
 assert.match(service,/tx.translationState.findMany/);
 assert.match(service,/take:LIMIT\+1/);
 assert.match(service,/resource: \{ shopId, deletedAt: null \}/);
 assert.doesNotMatch(service,/\.(create|update|delete|upsert|enqueue|translate)\(/);
});
test('SEO laboratory is local and review navigation uses exact existing work identity',()=>{
 const ui=r('app/lib/seo-studio.tsx'),route=r('app/routes/app._index.tsx');
 assert.match(route,/<SeoStudio language=\{language\} read=\{apiCall\}/);
 assert.match(ui,/onReview\(focused.candidate!.jobId,focused.candidate!.id,focused.candidate!.status\)/);
 assert.match(ui,/auditSeoField\(/);
 assert.match(ui,/ResourceLinks/);
 assert.match(ui,/controller.abort\(\)/);
 assert.match(ui,/snapshot\?\.truncated/);
 assert.doesNotMatch(ui,/method:\s*["']POST|translationsRegister|publishApproved/);
 assert.doesNotMatch(route,/const seoLoadedRows/);
});

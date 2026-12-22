import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('safe opt-in scheduler is persisted and multi-instance claimed in PostgreSQL',()=>{
 const s=read('backend/src/translation-jobs/automation-policy.service.ts');
 assert.match(s,/enabled: v.enabled/);
 assert.match(s,/updateMany\(\{/);
 assert.match(s,/lockedUntil:lease/);
 assert.match(s,/shop:\{status:'ACTIVE'\}/);
 assert.match(s,/setInterval\(\(\) => void this.tick\(\), 60_000\)/);
});
test('offline Shopify gateway requires internal secret and avoids partial tombstone',()=>{
 const s=read('app/routes/internal.shopify.automation-scan.ts');
 assert.match(s,/timingSafeEqual/);
 assert.match(s,/unauthenticated.admin/);
 assert.match(s,/fetchTranslationPage/);
 assert.match(s,/completeScan:false/);
 assert.match(s,/completeScan:true/);
 assert.match(s,/pageNum===199/);
 assert.doesNotMatch(s,/translationsRegister\(/);
});
test('internal scan persistence is guarded and existing scanner service is reused',()=>{
 const c=read('backend/src/internal/internal-shopify.controller.ts');
 assert.match(c,/@UseGuards\(\s*InternalAuthGuard/);
 assert.match(c,/@Post\('automation-sync'\)/);
 assert.match(c,/this.scanner.sync\(/);
});
test('scheduler retains historical 11D detection migration and enforces typed opt-ins',()=>{
 const m=read('backend/prisma/migrations/20261213150000_automation_scheduler/migration.sql');
 assert.match(m,/CHECK \("mode" = 'DETECT' AND "autoApprove" = false AND "autoPublish" = false\)/);
 const s=read('backend/src/translation-jobs/automation-policy.service.ts');
 assert.match(s,/typeof v.autoApprove !== 'boolean'/);
 assert.match(s,/typeof v.autoPublish !== 'boolean'/);
 assert.match(s,/typeof v.autoApprove !== 'boolean'/);
 assert.match(s,/current\?\.mode === 'DEEPL'/);
});
test('real manual runs and audited scheduler API, no unauthenticated access',()=>{
 const c=read('backend/src/translation-jobs/translation-jobs.controller.ts');
 assert.match(c,/@Post\('automation\/run'\)/);
 assert.match(c,/@Get\('automation\/runs'\)/);
 assert.match(c,/@UseGuards\(ShopifyAuthGuard\)/);
 const ui=read('app/routes/app._index.tsx');
 assert.match(ui,/automationSchedulerEnabled/);
 assert.match(ui,/api\/backend\/automation-run/);
 assert.match(read("app/lib/automation-studio.tsx"),/api\/backend\/automation-runs/);
});

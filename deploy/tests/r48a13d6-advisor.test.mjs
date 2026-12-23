import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('13D.6 migration adds three isolated tables and usage stage only',()=>{
 const sql=read('backend/prisma/migrations/20261224010000_seo_intelligence/migration.sql');
 assert.equal((sql.match(/CREATE TABLE "SeoIntelligence/g)||[]).length,3);
 assert.match(sql,/ADD VALUE 'SEO_INTELLIGENCE'/);
 assert.doesNotMatch(sql,/DROP |TRUNCATE |DELETE FROM|UPDATE "/i);
});
test('13D.6 authenticated read-only-input advisor never mutates translation or Google data',()=>{
 const service=read('backend/src/translation-jobs/seo-intelligence.service.ts'),source=read('backend/src/translation-jobs/seo-intelligence-source.ts'),controller=read('backend/src/translation-jobs/seo-intelligence.controller.ts');
 assert.match(controller,/UseGuards\(ShopifyAuthGuard\)/);
 assert.match(controller,/shop\.shopDomain/);
 assert.match(service,/pg_advisory_xact_lock/);
 assert.match(service,/confirmProviderUsage/);
 assert.match(service,/maxRetries:0/);
 assert.doesNotMatch(service,/translation(?:Job|State|Field|Resource)\.(?:create|update|delete|upsert)/);
 assert.doesNotMatch(source,/fetch\(|GscGoogle|\.upsert\(|\.update\(|\.create\(/);
 assert.match(source,/country3\(scope.country\)/);
 assert.match(source,/validPage\(u,host,property!/);
});
test('13D.6 UI has shared loader, tasks, report, schedule and explicit opt-in',()=>{
 const ui=read('app/lib/seo-intelligence.tsx'),studio=read('app/lib/seo-studio.tsx'),usage=read('app/routes/app._index.tsx');
 assert.match(studio,/\["advisor","SEO Advisor","SEO Advisor"\]/);
 for(const pattern of [/ScanLoading/,/confirmProviderUsage:true/,/downloadCsv/,/expectedVersion:editing.version/,/useGsc/,/monthlyCapCents/])assert.match(ui,pattern);
 assert.match(usage,/SEO_INTELLIGENCE/);
});

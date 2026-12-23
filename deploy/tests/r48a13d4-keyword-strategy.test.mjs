import {readFileSync as file} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=p=>file(p,'utf8');
test('13D.4 keyword service is tenant scoped, explicit and ledger backed with no Shopify, job or glossary writes',()=>{
 const controller=read('backend/src/translation-jobs/seo-keyword.controller.ts');
 const service=read('backend/src/translation-jobs/seo-keyword.service.ts');
 const proxy=read('app/routes/api.backend.seo-keywords.ts');
 assert.match(controller,/@UseGuards\(ShopifyAuthGuard\)/);
 assert.match(controller,/shop.shopDomain/);
 for(const pattern of [/shopId:shop.id,deletedAt:null/,/confirmProviderUsage!==true/,/pg_advisory_xact_lock/,/SEO_KEYWORD_STRATEGY/,/previousAttemptId/,/KEYWORD_PROPOSAL_CHANGED/,/expectedRevision/,/maxRetries:0/,/AbortSignal.timeout\(60000\)/])assert.match(service,pattern);
 assert.doesNotMatch(service,/translationsRegister|publishApproved|\.enqueue\(|translation(?:Job|Field|State)\.(?:create|update|delete)|glossary\.(?:create|update|delete)/);
 assert.match(proxy,/Missing Shopify ID token/);
 assert.match(proxy,/private, no-store/);
});
test('13D.4 schema only adds strategy and mapping tables and a ledger enum',()=>{
 const sql=read('backend/prisma/migrations/20261223210000_seo_keyword_strategy/migration.sql');
 assert.match(sql,/ALTER TYPE "TranslationUsageStage" ADD VALUE 'SEO_KEYWORD_STRATEGY'/);
 assert.match(sql,/CREATE TABLE "SeoKeywordMapping"/);
 assert.match(sql,/CREATE TABLE "SeoKeywordStrategyRun"/);
 assert.match(sql,/CREATE UNIQUE INDEX "SeoKeywordMapping_scope_key" ON "SeoKeywordMapping"\("shopId","resourceId","locale","country","marketId"\)/);
 assert.doesNotMatch(sql,/UPDATE "|DROP TABLE|DELETE FROM/);
});
test('13D.4 UI provides independent market, load, confirmation, history and manual adoption',()=>{
 const studio=read('app/lib/seo-studio.tsx'),panel=read('app/lib/seo-keyword.tsx'),advisor=read('app/lib/seo-advisor.tsx');
 assert.match(studio,/\["keywords","Keyword e strategia","Keywords and strategy"\]/);
 for(const pattern of [/ScanLoading/,/await confirm\(\.\.\.question\)/,/action:"analyze"/,/action:"save"/,/action:"apply"/,/activeRun.current/,/expectedRevision:draft.revision/,/setHistoryId/,/selected.length/])assert.match(panel,pattern);
 assert.doesNotMatch(panel,/window.confirm|window.alert|translationsRegister/);
 assert.match(advisor,/contextId:contextId\|\|null/);
 assert.match(read('backend/src/translation-jobs/seo-advisor.service.ts'),/editorialKeywordContext:keywordContext/);
});

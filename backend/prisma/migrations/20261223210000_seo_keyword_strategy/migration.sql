-- Additive: no updates to translations, glossary, jobs or prior SEO analyses.
ALTER TYPE "TranslationUsageStage" ADD VALUE 'SEO_KEYWORD_STRATEGY';

CREATE TABLE "SeoKeywordMapping" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "shopId" TEXT NOT NULL REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "resourceId" TEXT NOT NULL REFERENCES "TranslationResource"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "locale" TEXT NOT NULL,
  "country" TEXT NOT NULL,
  "marketId" TEXT NOT NULL DEFAULT '',
  "keywords" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "SeoKeywordMapping_scope_key" ON "SeoKeywordMapping"("shopId","resourceId","locale","country","marketId");
CREATE INDEX "SeoKeywordMapping_scope_idx" ON "SeoKeywordMapping"("shopId","locale","country","marketId");

CREATE TABLE "SeoKeywordStrategyRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "shopId" TEXT NOT NULL REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "locale" TEXT NOT NULL,
  "country" TEXT NOT NULL,
  "marketId" TEXT NOT NULL DEFAULT '',
  "fingerprint" TEXT NOT NULL,
  "selection" JSONB NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "usageEventId" TEXT NOT NULL,
  "report" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "SeoKeywordStrategyRun_usageEventId_key" ON "SeoKeywordStrategyRun"("usageEventId");
CREATE INDEX "SeoKeywordStrategyRun_scope_idx" ON "SeoKeywordStrategyRun"("shopId","locale","country","marketId","createdAt");
CREATE INDEX "SeoKeywordStrategyRun_shopId_status_createdAt_idx" ON "SeoKeywordStrategyRun"("shopId","status","createdAt");

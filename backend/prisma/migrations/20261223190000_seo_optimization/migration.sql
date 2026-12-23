-- Additive, no updates to existing translations, jobs, settings or ledger events.
ALTER TYPE "TranslationUsageStage" ADD VALUE 'SEO_OPTIMIZATION';
CREATE TABLE "SeoOptimizationAnalysis" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "stateId" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "usageEventId" TEXT NOT NULL,
  "report" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "SeoOptimizationAnalysis_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SeoOptimizationAnalysis_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SeoOptimizationAnalysis_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "TranslationState"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SeoOptimizationAnalysis_usageEventId_key" ON "SeoOptimizationAnalysis"("usageEventId");
CREATE INDEX "SeoOptimizationAnalysis_shopId_stateId_createdAt_idx" ON "SeoOptimizationAnalysis"("shopId","stateId","createdAt");
CREATE INDEX "SeoOptimizationAnalysis_shopId_createdAt_idx" ON "SeoOptimizationAnalysis"("shopId","createdAt");

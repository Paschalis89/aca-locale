-- Additive; the translation and provider ledgers are not modified.
CREATE TABLE "SeoTechnicalAuditRun" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "plan" JSONB NOT NULL,
  "results" JSONB NOT NULL,
  "total" INTEGER NOT NULL,
  "completed" INTEGER NOT NULL DEFAULT 0,
  "claimToken" TEXT,
  "claimedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "SeoTechnicalAuditRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SeoTechnicalAuditRun_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SeoTechnicalAuditRun_shopId_locale_createdAt_idx" ON "SeoTechnicalAuditRun"("shopId","locale","createdAt");
CREATE INDEX "SeoTechnicalAuditRun_shopId_status_idx" ON "SeoTechnicalAuditRun"("shopId","status");
CREATE INDEX "SeoTechnicalAuditRun_shopId_createdAt_idx" ON "SeoTechnicalAuditRun"("shopId","createdAt");

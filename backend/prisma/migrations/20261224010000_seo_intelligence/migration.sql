-- AlterEnum
ALTER TYPE "TranslationUsageStage" ADD VALUE 'SEO_INTELLIGENCE';

-- CreateTable
CREATE TABLE "SeoIntelligencePolicy" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "marketId" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL DEFAULT 'PRE_LAUNCH',
    "useGsc" BOOLEAN NOT NULL DEFAULT false,
    "frequency" TEXT NOT NULL DEFAULT 'MANUAL',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "monthlyCapCents" INTEGER NOT NULL DEFAULT 0,
    "provider" TEXT,
    "model" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "nextRunAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeoIntelligencePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeoIntelligenceRun" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "marketId" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL,
    "useGsc" BOOLEAN NOT NULL,
    "origin" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "usageEventId" TEXT NOT NULL,
    "reservedMicrousd" INTEGER NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "report" JSONB,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SeoIntelligenceRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeoIntelligenceTask" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "marketId" TEXT NOT NULL DEFAULT '',
    "evidenceKey" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "gid" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "impact" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "version" INTEGER NOT NULL DEFAULT 1,
    "note" TEXT NOT NULL DEFAULT '',
    "lastRunId" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "history" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "SeoIntelligenceTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SeoIntelligencePolicy_enabled_nextRunAt_idx" ON "SeoIntelligencePolicy"("enabled", "nextRunAt");

-- CreateIndex
CREATE UNIQUE INDEX "SeoIntelligencePolicy_scope_key" ON "SeoIntelligencePolicy"("shopId", "locale", "country", "marketId");

-- CreateIndex
CREATE UNIQUE INDEX "SeoIntelligenceRun_usageEventId_key" ON "SeoIntelligenceRun"("usageEventId");

-- CreateIndex
CREATE INDEX "SeoIntelligenceRun_scope_idx" ON "SeoIntelligenceRun"("shopId", "locale", "country", "marketId", "createdAt");

-- CreateIndex
CREATE INDEX "SeoIntelligenceRun_shopId_status_createdAt_idx" ON "SeoIntelligenceRun"("shopId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SeoIntelligenceTask_scope_idx" ON "SeoIntelligenceTask"("shopId", "locale", "country", "marketId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SeoIntelligenceTask_scope_key" ON "SeoIntelligenceTask"("shopId", "locale", "country", "marketId", "evidenceKey");

-- AddForeignKey
ALTER TABLE "SeoIntelligencePolicy" ADD CONSTRAINT "SeoIntelligencePolicy_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeoIntelligenceRun" ADD CONSTRAINT "SeoIntelligenceRun_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeoIntelligenceTask" ADD CONSTRAINT "SeoIntelligenceTask_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

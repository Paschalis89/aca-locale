-- R4.8A.11D: scheduler is opt-in. Approval, publishing and DeepL remain locked.
ALTER TABLE "AutomationPolicy" DROP CONSTRAINT "AutomationPolicy_safe_mode";
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_safe_mode"
  CHECK ("mode" = 'DETECT' AND "autoApprove" = false AND "autoPublish" = false);
ALTER TABLE "AutomationPolicy" ADD COLUMN "nextRunAt" TIMESTAMP(3);
ALTER TABLE "AutomationPolicy" ADD COLUMN "lockedUntil" TIMESTAMP(3);
ALTER TABLE "AutomationPolicy" ADD COLUMN "lastRunAt" TIMESTAMP(3);
ALTER TABLE "AutomationPolicy" ADD COLUMN "lastError" TEXT;
CREATE TABLE "AutomationRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "shopId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "resourceTypes" JSONB NOT NULL,
  "targetLocale" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "scannedResources" INTEGER NOT NULL DEFAULT 0,
  "errorMessage" TEXT,
  CONSTRAINT "AutomationRun_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationRun_status" CHECK ("status" IN ('RUNNING','SUCCESS','FAILED')),
  CONSTRAINT "AutomationRun_reason" CHECK ("reason" IN ('MANUAL','SCHEDULED'))
);
CREATE INDEX "AutomationRun_shopId_startedAt_idx" ON "AutomationRun" ("shopId", "startedAt");

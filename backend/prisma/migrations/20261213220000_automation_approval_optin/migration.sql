-- 11F: opt-in strict approval; never enables Shopify publishing.
ALTER TABLE "AutomationPolicy" ADD COLUMN "autoApproveStrict" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AutomationPolicy" ADD COLUMN "approvalEnabledAt" TIMESTAMP(3);
ALTER TABLE "AutomationPolicy" DROP CONSTRAINT "AutomationPolicy_safe_mode";
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_safe_mode" CHECK (
  "mode" IN ('DETECT','DEEPL') AND "autoPublish" = false
  AND ("autoApprove" = false OR ("mode" = 'DEEPL' AND "autoApproveStrict" = true))
);
CREATE TABLE "AutomationApprovalDecision" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "shopId" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "decision" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "sourceDigest" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutomationApprovalDecision_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationApprovalDecision_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "TranslationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationApprovalDecision_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "TranslationJobItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationApprovalDecision_decision_check" CHECK ("decision" IN ('APPROVED','SKIPPED'))
);
CREATE UNIQUE INDEX "AutomationApprovalDecision_itemId_key" ON "AutomationApprovalDecision"("itemId");
CREATE INDEX "AutomationApprovalDecision_shopId_createdAt_idx" ON "AutomationApprovalDecision"("shopId", "createdAt");
CREATE INDEX "AutomationApprovalDecision_jobId_createdAt_idx" ON "AutomationApprovalDecision"("jobId", "createdAt");

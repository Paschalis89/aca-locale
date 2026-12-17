-- 11G: separate explicit publication consent; existing policies remain OFF.
ALTER TABLE "AutomationPolicy" ADD COLUMN "publicationEnabledAt" TIMESTAMP(3);
ALTER TABLE "AutomationPolicy" DROP CONSTRAINT "AutomationPolicy_safe_mode";
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_safe_mode" CHECK (
  "mode" IN ('DETECT','DEEPL')
  AND (NOT "autoApprove" OR ("mode" = 'DEEPL' AND "autoApproveStrict"))
  AND (
    (NOT "autoPublish" AND "publicationEnabledAt" IS NULL)
    OR ("autoPublish" AND "mode" = 'DEEPL' AND "autoApprove" AND "autoApproveStrict"
        AND "scope" = 'SELECTED' AND "approvalEnabledAt" IS NOT NULL
        AND "publicationEnabledAt" IS NOT NULL AND "publicationEnabledAt" >= "approvalEnabledAt")
  )
);

CREATE TABLE "AutomationPublicationDecision" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "shopId" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "decision" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "sourceDigest" TEXT NOT NULL,
  "valueDigest" TEXT NOT NULL,
  "publicationEnabledAt" TIMESTAMP(3) NOT NULL,
  "attemptToken" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "writeAuthorizedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AutomationPublicationDecision_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationPublicationDecision_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "TranslationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationPublicationDecision_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "TranslationJobItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationPublicationDecision_decision_check" CHECK ("decision" IN ('IN_PROGRESS','PUBLISHED','RECONCILED','SKIPPED','FAILED')),
  CONSTRAINT "AutomationPublicationDecision_attempts_check" CHECK ("attempts" BETWEEN 0 AND 4),
  CONSTRAINT "AutomationPublicationDecision_write_check" CHECK ("decision" NOT IN ('PUBLISHED','RECONCILED') OR "writeAuthorizedAt" IS NOT NULL)
);
CREATE UNIQUE INDEX "AutomationPublicationDecision_itemId_key" ON "AutomationPublicationDecision"("itemId");
CREATE UNIQUE INDEX "AutomationPublicationDecision_attemptToken_key" ON "AutomationPublicationDecision"("attemptToken");
CREATE INDEX "AutomationPublicationDecision_shopId_createdAt_idx" ON "AutomationPublicationDecision"("shopId","createdAt");
CREATE INDEX "AutomationPublicationDecision_jobId_createdAt_idx" ON "AutomationPublicationDecision"("jobId","createdAt");

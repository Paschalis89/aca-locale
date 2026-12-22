ALTER TABLE "AutomationPolicy" ADD COLUMN "themeAutomationThemeId" TEXT;
ALTER TABLE "AutomationRun" ADD COLUMN "themeId" TEXT, ADD COLUMN "themeSummary" JSONB;
CREATE TABLE "ThemeAutomationAttempt" (
 "id" TEXT NOT NULL, "shopId" TEXT NOT NULL, "runId" TEXT NOT NULL, "draftId" TEXT NOT NULL,
 "resourceGid" TEXT NOT NULL, "fieldKey" TEXT NOT NULL, "sourceDigest" TEXT NOT NULL,
 "targetLocale" TEXT NOT NULL, "characters" INTEGER NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'RESERVED', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "finishedAt" TIMESTAMP(3),
 CONSTRAINT "ThemeAutomationAttempt_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "ThemeAutomationAttempt_characters_check" CHECK ("characters" BETWEEN 1 AND 2000),
 CONSTRAINT "ThemeAutomationAttempt_status_check" CHECK ("status" IN ('RESERVED','NEEDS_REVIEW','VALIDATION_FAILED','FAILED','UNKNOWN')),
 CONSTRAINT "ThemeAutomationAttempt_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ThemeAutomationAttempt_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AutomationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ThemeAutomationAttempt_runId_resourceGid_fieldKey_key" ON "ThemeAutomationAttempt"("runId","resourceGid","fieldKey");
CREATE INDEX "ThemeAutomationAttempt_shopId_targetLocale_createdAt_idx" ON "ThemeAutomationAttempt"("shopId","targetLocale","createdAt");
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_theme_opt_in_check"
CHECK ("themeAutomationThemeId" IS NULL OR ("themeAutomationThemeId" ~ '^[1-9][0-9]{0,19}$' AND NOT "autoPublish" AND "targetLocale" = 'en'));

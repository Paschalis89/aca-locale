-- 11E opt-in DeepL only; auto approval and publication remain locked.
ALTER TABLE "AutomationPolicy" DROP CONSTRAINT "AutomationPolicy_safe_mode";
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_safe_mode" CHECK ("mode" IN ('DETECT','DEEPL') AND "autoApprove" = false AND "autoPublish" = false);
ALTER TABLE "AutomationPolicy" ADD COLUMN "deeplDailyCharacterLimit" INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE "AutomationPolicy" ADD COLUMN "deeplPerRunCharacterLimit" INTEGER NOT NULL DEFAULT 2000;
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_deepl_daily_limit" CHECK ("deeplDailyCharacterLimit" BETWEEN 1000 AND 20000);
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_deepl_per_run_limit" CHECK ("deeplPerRunCharacterLimit" BETWEEN 500 AND 5000 AND "deeplPerRunCharacterLimit" <= "deeplDailyCharacterLimit");
ALTER TABLE "AutomationRun" ADD COLUMN "deeplJobId" TEXT;
ALTER TABLE "AutomationRun" ADD COLUMN "deeplResult" TEXT;
ALTER TABLE "AutomationRun" ADD COLUMN "deeplItems" INTEGER NOT NULL DEFAULT 0;

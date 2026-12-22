-- R4.8A.13A: broaden existing integer interval; retain every saved policy.
BEGIN;
ALTER TABLE "AutomationPolicy" DROP CONSTRAINT "AutomationPolicy_interval";
ALTER TABLE "AutomationPolicy" ADD CONSTRAINT "AutomationPolicy_interval"
  CHECK ("intervalHours" BETWEEN 1 AND 168);
-- Nullable provenance: no invented backfill for historical publications.
ALTER TABLE "TranslationJobItem" ADD COLUMN "publicationActor" TEXT;
ALTER TABLE "TranslationJobItem" ADD CONSTRAINT "TranslationJobItem_publicationActor_check"
  CHECK ("publicationActor" IS NULL OR "publicationActor" IN ('MANUAL','AUTOMATIC','RECONCILED'));
COMMIT;

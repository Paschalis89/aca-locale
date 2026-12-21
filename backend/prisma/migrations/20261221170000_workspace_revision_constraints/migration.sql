-- R4.8A.12S.1: admit the standard manual revision audit event added in 12N.
-- Preserve the previously deployed migration and all historical rows.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "TranslationWorkspaceEvent"
    DROP CONSTRAINT "TranslationWorkspaceEvent_action_check",
    DROP CONSTRAINT "TranslationWorkspaceEvent_field_check",
    ADD CONSTRAINT "TranslationWorkspaceEvent_action_check"
        CHECK ("action" IN ('ARCHIVE', 'RESTORE', 'DISCARD')
            OR ("action" = 'REVISE' AND "kind" = 'STANDARD')),
    ADD CONSTRAINT "TranslationWorkspaceEvent_field_check"
        CHECK (("action" IN ('DISCARD', 'REVISE')) = ("field" IS NOT NULL));

COMMIT;

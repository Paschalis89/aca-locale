#!/usr/bin/env bash
# Read-only report: no translation text, reasons or user identifiers.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec -i aca-locale-postgres sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === QA-12R: SAVED STANDARD VALIDATIONS ===
SELECT status,"validationVersion",COUNT(*) AS items
FROM "TranslationJobItem"
WHERE status IN ('VALIDATED','NEEDS_REVIEW','APPROVED','PUBLISHED')
GROUP BY 1,2 ORDER BY 1,2;
\echo === SAVED MANUAL EXCEPTIONS (NO TEXT OR REVIEWER DETAILS) ===
WITH reports AS (
 SELECT 'STANDARD' AS origin, i.id AS item_id, i.status::text AS status,
        i."validationIssues"::jsonb AS issues
 FROM "TranslationJobItem" i
 UNION ALL
 SELECT 'THEME', d.id||':'||COALESCE(f->>'key','?'), COALESCE(f->>'itemStatus','PENDING'), f->'validationIssues'
 FROM "ThemeTranslationDraft" d
 CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f
)
SELECT origin,status,COUNT(DISTINCT item_id) AS fields,COUNT(*) AS groups,
       SUM(CASE WHEN issue->'manualException'->>'count' ~ '^[0-9]+$'
                THEN (issue->'manualException'->>'count')::int ELSE 0 END) AS accepted_occurrences
FROM reports CROSS JOIN LATERAL
jsonb_array_elements(CASE WHEN jsonb_typeof(issues)='array' THEN issues ELSE '[]'::jsonb END) issue
WHERE issue->>'code'='GLOSSARY_MANUAL_EXCEPTION'
GROUP BY 1,2 ORDER BY 1,2;
\echo === PRESERVED PUBLICATION AND AUDIT COUNTS ===
SELECT (SELECT COUNT(*) FROM "TranslationJobItem" WHERE "publishedAt" IS NOT NULL) AS standard_published,
       (SELECT COUNT(*) FROM "ThemeTranslationDraft" d CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f WHERE f->>'itemStatus'='PUBLISHED') AS theme_published,
       (SELECT COUNT(*) FROM "GlossaryEntry") AS glossary_entries,
       (SELECT COUNT(*) FROM "AutomationApprovalDecision") AS auto_approval_audit,
       (SELECT COUNT(*) FROM "AutomationPublicationDecision") AS auto_publication_audit;
\echo === SAFETY ===
SELECT p.enabled,p."autoApprove",p."autoPublish",s."requireHumanReview",s."enableAiReview"
FROM "AutomationPolicy" p JOIN "ShopSettings" s ON s."shopId"=p."shopId";
COMMIT;
SQL

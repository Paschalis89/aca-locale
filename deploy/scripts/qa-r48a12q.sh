#!/usr/bin/env bash
# Read-only report: persisted validation is not a new check of an editor.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec -i aca-locale-postgres sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === QA-12Q: SAVED VALIDATION VERSIONS ===
SELECT status,"validationVersion",COUNT(*) AS items
FROM "TranslationJobItem"
WHERE status IN ('VALIDATED','NEEDS_REVIEW','APPROVED','PUBLISHED')
GROUP BY 1,2 ORDER BY 1,2;
\echo === OPEN PROPOSAL DIAGNOSTICS (SAVED ONLY) ===
SELECT i.id AS item_id,i."jobId",r."resourceType",f.key,
       j."targetLocale",i."validationVersion",issue->>'code' AS code,
       issue->>'sourceTerm' AS term,issue->>'expectedCount' AS expected,
       issue->>'actualCount' AS found,issue->>'missingCount' AS missing
FROM "TranslationJobItem" i
JOIN "TranslationJob" j ON j.id=i."jobId"
JOIN "TranslationField" f ON f.id=i."fieldId"
JOIN "TranslationResource" r ON r.id=f."resourceId"
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i."validationIssues"::jsonb)='array' THEN i."validationIssues"::jsonb ELSE '[]'::jsonb END) issue
WHERE i.status IN ('VALIDATED','NEEDS_REVIEW')
AND issue->>'code' IN ('GLOSSARY_REQUIRED_TERM_MISSING','GLOSSARY_PROTECTED_TERM_CHANGED','NUMBER_TOKEN_MISMATCH')
ORDER BY i.id LIMIT 100;
\echo === SAFETY ===
SELECT p.enabled,p."autoApprove",p."autoPublish",s."requireHumanReview",s."enableAiReview"
FROM "AutomationPolicy" p JOIN "ShopSettings" s ON s."shopId"=p."shopId";
COMMIT;
SQL

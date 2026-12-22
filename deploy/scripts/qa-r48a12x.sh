#!/usr/bin/env bash
# Read-only QA for the unified jobs workspace; no translation, approval or publication.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-12X: RUNNING APPLICATION ==='
for SERVICE in backend web; do
  test "$(docker inspect "aca-locale-$SERVICE" --format '{{.State.Health.Status}}')" = healthy
done
docker exec aca-locale-backend sh -ec 'grep -q "resourceSummary" dist/translation-jobs/translation-jobs.service.js'
docker exec aca-locale-web sh -ec '
  grep -R -l -F "aca-jx-list" build/client/assets
  grep -R -l -F "aca-jx-detail" build/client/assets
  grep -R -l -F "aca-jx-field" build/client/assets
'
echo '=== QA-12X: JOB EXECUTION AND EDITORIAL STATUS ==='
docker exec -i aca-locale-postgres sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === STANDARD JOB EXECUTION / ORIGIN ===
SELECT status,"targetLocale",
       CASE WHEN "automationKey" IS NOT NULL OR origin::text='SHOPIFY_CHANGE' THEN 'AUTOMATIC' ELSE origin::text END AS origin,
       COUNT(*) AS jobs,SUM("totalItems") AS fields
FROM "TranslationJob" GROUP BY 1,2,3 ORDER BY 1,2,3;
\echo === STANDARD FIELD EDITORIAL STATUS (NOT LIVE SHOPIFY) ===
SELECT j."targetLocale",i.status,COUNT(*) AS fields
FROM "TranslationJobItem" i JOIN "TranslationJob" j ON j.id=i."jobId"
GROUP BY 1,2 ORDER BY 1,2;
\echo === STANDARD JOB FIELD COUNT MISMATCH (EXPECTED ZERO ROWS; REPORT ONLY) ===
SELECT j.id,j.status,j."totalItems",COUNT(i.id) AS stored_fields
FROM "TranslationJob" j LEFT JOIN "TranslationJobItem" i ON i."jobId"=j.id
GROUP BY j.id HAVING j."totalItems"<>COUNT(i.id) ORDER BY j.id;
\echo === STANDARD RESOURCE TITLES AVAILABLE ===
SELECT r."resourceType",COUNT(DISTINCT r.id) AS resources,
       COUNT(DISTINCT r.id) FILTER (WHERE NULLIF(BTRIM(t."sourceValue"),'') IS NOT NULL) AS with_title
FROM "TranslationJobItem" i JOIN "TranslationField" f ON f.id=i."fieldId"
JOIN "TranslationResource" r ON r.id=f."resourceId"
LEFT JOIN "TranslationField" t ON t."resourceId"=r.id AND t.key='title' AND t."deletedAt" IS NULL
GROUP BY 1 ORDER BY 1;
COMMIT;
SQL
echo '=== QA-12X: PREVIOUS THEME AND PROTECTED DATA CONTRACTS ==='
bash deploy/scripts/qa-r48a12w1.sh
echo '[PASS] Read-only QA completed. Verify the Jobs list and exact field navigation manually.'

#!/usr/bin/env bash
# Read-only QA of the deployed Review Studio. No Shopify writes or paid AI calls.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-12Y: RUNNING REVIEW STUDIO ==='
for service in backend web; do
  test "$(docker inspect "aca-locale-$service" --format '{{.State.Health.Status}}')" = healthy
done
docker exec aca-locale-backend sh -ec '
  test -s dist/translation-jobs/discarded-reopen-proof.js
  test -s dist/translation-validation/review-glossary-marks.js
  grep -q REOPEN_DISCARDED dist/translation-jobs/workspace-lifecycle.service.js
  grep -q REOPEN_DISCARDED dist/translation-jobs/theme-draft-translation.service.js
  grep -q reviewOne dist/translation-jobs/translation-jobs.controller.js
'
docker exec aca-locale-web sh -ec '
  grep -R -l -F "aca-ry-list" build/client/assets
  grep -R -l -F "aca-ry-detail" build/client/assets
  grep -R -l -F "aca-ry-protected" build/client/assets
  grep -R -l -F "AcaStoreReopenSource" build/server
'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
BEGIN READ ONLY;
SELECT status,count(*) FROM "TranslationJobItem" GROUP BY status ORDER BY status;
SELECT f->>'itemStatus' AS status,count(*) FROM "ThemeTranslationDraft", LATERAL jsonb_array_elements("selectedFields"::jsonb) AS f GROUP BY 1 ORDER BY 1;
SELECT count(*) AS standard_reopen_audit FROM "TranslationWorkspaceEvent" WHERE kind='STANDARD' AND action='REVISE';
SELECT enabled,"autoApprove","autoPublish" FROM "AutomationPolicy";
SELECT "autoTranslate","autoPublish","requireHumanReview","enableAiReview" FROM "ShopSettings";
COMMIT;
SQL
bash deploy/scripts/qa-r48a12x1.sh
echo '[PASS] 12Y QA in sola lettura. Esegui lo smoke test manuale senza pubblicare.'

#!/usr/bin/env bash
# Read-only QA: no Shopify mutation, no provider calls.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-12Z: PUBLICATION STUDIO ==='
for service in backend web; do
  test "$(docker inspect "aca-locale-$service" --format '{{.State.Health.Status}}')" = healthy
done
docker exec aca-locale-backend sh -ec '
  grep -q PUBLICATION_ATTENTION dist/translation-jobs/translation-jobs.service.js
  grep -q manualStudio dist/translation-publication/translation-publication.service.js
'
docker exec aca-locale-web sh -ec '
  grep -R -l -F "aca-pz-list" build/client/assets
  grep -R -l -F "aca-pz-detail" build/client/assets
  grep -R -l -F "PREFLIGHT_CHANGED" build/server
  grep -R -l -F "publication-preflight" build/server
'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
BEGIN READ ONLY;
SELECT status,count(*) FROM "TranslationJobItem" GROUP BY status ORDER BY status;
SELECT f->>'itemStatus' AS status,count(*) FROM "ThemeTranslationDraft", LATERAL jsonb_array_elements("selectedFields"::jsonb) AS f GROUP BY 1 ORDER BY 1;
SELECT status,count(*) FROM "ThemeTranslationDraft" GROUP BY status ORDER BY status;
SELECT decision,count(*) FROM "AutomationPublicationDecision" GROUP BY decision ORDER BY decision;
SELECT enabled,"autoApprove","autoPublish" FROM "AutomationPolicy";
SELECT "autoTranslate","autoPublish","requireHumanReview","enableAiReview" FROM "ShopSettings";
COMMIT;
SQL
bash deploy/scripts/qa-r48a12y.sh
echo '[PASS] 12Z QA in sola lettura. Esegui lo smoke test manuale senza pubblicare.'

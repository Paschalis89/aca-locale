#!/usr/bin/env bash
# Read-only QA: do not activate scheduler, call Shopify or modify translations.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-13A: AUTOMATION STUDIO ==='
for service in backend web; do
  test "$(docker inspect "aca-locale-$service" --format '{{.State.Health.Status}}')" = healthy
done
docker exec aca-locale-backend sh -ec '
  grep -q runHistory dist/translation-jobs/automation-policy.service.js
  grep -q publicationActor dist/translation-publication/translation-publication.service.js
'
docker exec aca-locale-web sh -ec '
  grep -R -l -F "aca-a13-history" build/client/assets
  grep -R -l -F "aca-origin-badge" build/client/assets
  grep -R -l -F "aca-a13-frequency" build/client/assets
'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
BEGIN READ ONLY;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name='20261222173000_automation_studio' AND finished_at IS NOT NULL AND rolled_back_at IS NULL) THEN RAISE EXCEPTION '13A migration missing'; END IF;
 IF (SELECT count(*) FROM pg_constraint WHERE conname IN ('AutomationPolicy_interval','TranslationJobItem_publicationActor_check') AND convalidated) <> 2 THEN RAISE EXCEPTION '13A constraints missing'; END IF;
END $$;
SELECT conname,convalidated,pg_get_constraintdef(oid) FROM pg_constraint WHERE conname IN ('AutomationPolicy_interval','TranslationJobItem_publicationActor_check') ORDER BY 1;
SELECT enabled,mode,"intervalHours","lastRunAt","nextRunAt","autoApprove","autoPublish" FROM "AutomationPolicy";
SELECT status,reason,count(*) FROM "AutomationRun" GROUP BY status,reason ORDER BY 1,2;
SELECT COALESCE("publicationActor",'NON_REGISTRATA') AS actor,count(*) FROM "TranslationJobItem" WHERE status='PUBLISHED' GROUP BY 1 ORDER BY 1;
SELECT "autoTranslate","autoPublish","requireHumanReview","enableAiReview" FROM "ShopSettings";
COMMIT;
SQL
bash deploy/scripts/qa-r48a12z.sh
echo '[PASS] 13A QA in sola lettura. Verifica intervallo personalizzato con scheduler disattivato.'

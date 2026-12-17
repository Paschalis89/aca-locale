#!/usr/bin/env bash
# Deploy R4.8A.12G, without activating publication.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
BASE=$(git rev-parse 31f0f44)
SUBJECT='feat(locale): multilingual glossary and metered translation preview (R4.8A.12G)'
trap 'echo "[STOP] Inspect failing step, compose status and migration status. Do not enable automation or repeat a Shopify mutation; no automatic rollback." >&2' ERR

dc() { docker compose --env-file deploy/.env.production -f docker-compose.production.yml "$@"; }
sql() {
  docker exec -i aca-locale-postgres sh -ec '
    export PGPASSWORD="$POSTGRES_PASSWORD"
    exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
  '
}
check_safety() {
  local result
  result=$(sql <<'SQL'
SELECT CASE WHEN
    EXISTS (SELECT 1 FROM "ShopSettings")
    AND EXISTS (SELECT 1 FROM "AutomationPolicy")
    AND NOT EXISTS (SELECT 1 FROM "AutomationPolicy"
      WHERE "enabled" OR "autoApprove" OR "autoPublish" OR "publicationEnabledAt" IS NOT NULL OR "nextRunAt" IS NOT NULL OR "lockedUntil" IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM "ShopSettings" WHERE "autoTranslate" OR "autoPublish" OR NOT "requireHumanReview")
    AND NOT EXISTS (SELECT 1 FROM "TranslationJob" WHERE "status" IN ('QUEUED','RUNNING'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationRun" WHERE "status" = 'RUNNING')
THEN 'PASS' ELSE 'FAIL' END;
SQL
  )
  if [[ "$result" != PASS ]]; then
    echo '[STOP] Disable scheduler, strict approval and publication; restore mandatory review, wait for active jobs/scans.' >&2
    return 1
  fi
  echo '[PASS] Automation off; mandatory review on; jobs and scans idle.'
}
counts() {
  sql <<'SQL'
SELECT
  (SELECT COUNT(*) FROM "TranslationJobItem" WHERE "publishedAt" IS NOT NULL) || '|' ||
  (SELECT COUNT(*) FROM "AutomationApprovalDecision") || '|' ||
  (SELECT COUNT(*) FROM "TranslationJobItem" WHERE status = 'APPROVED') || '|' ||
  (SELECT COUNT(*) FROM "AutomationPublicationDecision") || '|' ||
  (SELECT COUNT(*) FROM "Glossary") || '|' ||
  (SELECT COUNT(*) FROM "GlossaryEntry") || '|' ||
  (SELECT COUNT(*) FROM "TranslationUsageEvent");
SQL
}

# Track business fields and pre-existing profiles across the additive migration.
glossary_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(e) - 'linguisticProfile' ORDER BY e.id)::text,'[]')) FROM "GlossaryEntry" e;
SQL
}
profile_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(COALESCE(to_jsonb(e)->'linguisticProfile','{}'::jsonb) ORDER BY e.id)::text,'[]')) FROM "GlossaryEntry" e;
SQL
}

echo '=== ACA LOCALE R4.8A.12G PRODUCTION ==='
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD^)" = "$BASE"
test "$(git log -1 --format=%s)" = "$SUBJECT"
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
dc config --quiet
check_safety
BEFORE=$(counts)
GLOSSARY_BEFORE=$(glossary_signature)
PROFILE_BEFORE=$(profile_signature)

echo '=== 1. VERIFIED BACKUP ==='
bash deploy/scripts/backup.sh

echo '=== 2. BUILD BACKEND AND WEB ==='
dc build backend web
check_safety
test "$(counts)" = "$BEFORE"
NEW_BACKEND=$(docker image inspect aca-locale-backend:latest --format '{{.Id}}')
NEW_WEB=$(docker image inspect aca-locale-web:latest --format '{{.Id}}')

echo '=== 3. ACTIVATE NEW IMAGES AND APPLY ADDITIVE MIGRATION ==='
dc up -d --no-deps --force-recreate --wait --wait-timeout 300 backend web
dc ps -a
for SERVICE in backend web; do
  CID=$(dc ps -q "$SERVICE")
  test -n "$CID"
  test "$(docker inspect "$CID" --format '{{.State.Health.Status}}')" = healthy
  if [[ "$SERVICE" == backend ]]; then EXPECTED=$NEW_BACKEND; else EXPECTED=$NEW_WEB; fi
  test "$(docker inspect "$CID" --format '{{.Image}}')" = "$EXPECTED"
  echo "[PASS] $SERVICE healthy, new image active"
done

echo '=== 4. MIGRATION STATUS AND SAFETY VERIFICATION ==='
dc exec -T backend npx prisma migrate status
check_safety
test "$(counts)" = "$BEFORE"
test "$(glossary_signature)" = "$GLOSSARY_BEFORE"
test "$(profile_signature)" = "$PROFILE_BEFORE"
RESULT=$(sql <<'SQL'
SELECT CASE WHEN
  NOT EXISTS (SELECT 1 FROM "AutomationPolicy" WHERE "publicationEnabledAt" IS NOT NULL)
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='GlossaryEntry' AND column_name='linguisticProfile')
  AND EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='TranslationUsageStage' AND e.enumlabel='GLOSSARY_PREVIEW')
THEN 'PASS' ELSE 'FAIL' END;
SQL
)
test "$RESULT" = PASS
dc exec -T web sh -ec '
  grep -R -l -F "Test glossario" ./build/client/assets
  grep -R -l -F "Anteprima traduzione completa" ./build/client/assets
  grep -R -l -F "Categoria linguistica" ./build/client/assets
  grep -R -l -F "Traduci con DeepL" ./build/client/assets
  grep -R -l -F "Pubblicazione automatica protetta (11G)" ./build/client/assets
'
git log -1 --oneline
echo "[PASS] R4.8A.12G deployed. Published/approved items, audit, glossary and usage counts preserved: $BEFORE"
echo '[PASS] Automation remains OFF. No live DeepL call or Shopify mutation in deployment. QA glossary before QA-11G.'

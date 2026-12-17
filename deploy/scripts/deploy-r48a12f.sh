#!/usr/bin/env bash
# Deploy R4.8A.12F frontend only, without activating publication.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
BASE=$(git rev-parse 9d448d2)
SUBJECT='fix(locale): style glossary row action buttons (R4.8A.12F)'
trap 'echo "[STOP] Inspect failing step and compose status. Do not enable automation; no automatic rollback." >&2' ERR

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
  (SELECT COUNT(*) FROM "GlossaryEntry");
SQL
}

echo '=== ACA LOCALE R4.8A.12F PRODUCTION (WEB ONLY) ==='
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD^)" = "$BASE"
test "$(git log -1 --format=%s)" = "$SUBJECT"
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
test -z "$(git diff --name-only HEAD^ HEAD -- backend prisma)"
dc config --quiet
check_safety
BEFORE=$(counts)

BACKEND_CID=$(dc ps -q backend)
test -n "$BACKEND_CID"
test "$(docker inspect "$BACKEND_CID" --format '{{.State.Health.Status}}')" = healthy
BACKEND_IMAGE=$(docker inspect "$BACKEND_CID" --format '{{.Image}}')
test -n "$BACKEND_IMAGE"

echo '=== 1. VERIFIED BACKUP ==='
bash deploy/scripts/backup.sh

echo '=== 2. BUILD WEB ONLY ==='
dc build web
NEW_WEB=$(docker image inspect aca-locale-web:latest --format '{{.Id}}')
check_safety
test "$(counts)" = "$BEFORE"

echo '=== 3. ACTIVATE WEB ONLY ==='
dc up -d --no-deps --force-recreate --wait --wait-timeout 300 web
dc ps -a
WEB_CID=$(dc ps -q web)
test -n "$WEB_CID"
test "$(docker inspect "$WEB_CID" --format '{{.State.Health.Status}}')" = healthy
test "$(docker inspect "$WEB_CID" --format '{{.Image}}')" = "$NEW_WEB"
echo '[PASS] Web healthy, new image active'
test "$(dc ps -q backend)" = "$BACKEND_CID"
test "$(docker inspect "$BACKEND_CID" --format '{{.Image}}')" = "$BACKEND_IMAGE"
test "$(docker inspect "$BACKEND_CID" --format '{{.State.Health.Status}}')" = healthy
echo '[PASS] Backend unchanged and healthy'

echo '=== 4. SAFETY AND FRONTEND BUILD VERIFICATION ==='
check_safety
AFTER=$(counts)
echo "Before: $BEFORE"
echo "After:  $AFTER"
test "$AFTER" = "$BEFORE"
dc exec -T web sh -ec '
  grep -R -l -F "aca-glossary-row-button" ./build/client/assets
  grep -R -l -F "aca-glossary-row-danger" ./build/client/assets
'
git log -1 --oneline
echo '[PASS] R4.8A.12F deployed. No backend restart or database migration. Counts preserved.'
echo '[PASS] Automation remains OFF. Verify glossary buttons in the browser.'

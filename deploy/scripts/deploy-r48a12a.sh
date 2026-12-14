#!/usr/bin/env bash
# R4.8A.12A: deploy the already-pulled release, with no database changes.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
BASE=ca7fd5abe3646143b033215b37d4a796eefcdd0c
SUBJECT='feat(locale): restyle system workspaces and shop review guard (R4.8A.12A)'
trap 'echo "[STOP] Inspect the last failed step and current containers before retrying. No automatic rollback or settings changes." >&2' ERR

dc() { docker compose --env-file deploy/.env.production -f docker-compose.production.yml "$@"; }
check_safety() {
  local result
  result=$(docker exec -i aca-locale-postgres sh -ec '
    export PGPASSWORD="$POSTGRES_PASSWORD"
    exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
  ' <<'SQL'
SELECT CASE WHEN
    EXISTS (SELECT 1 FROM "ShopSettings")
    AND EXISTS (SELECT 1 FROM "AutomationPolicy")
    AND NOT EXISTS (SELECT 1 FROM "AutomationPolicy" WHERE "enabled" OR "autoPublish")
    AND NOT EXISTS (SELECT 1 FROM "ShopSettings" WHERE "autoTranslate" OR "autoPublish" OR NOT "requireHumanReview")
    AND NOT EXISTS (SELECT 1 FROM "TranslationJob" WHERE "status" IN ('QUEUED','RUNNING'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationRun" WHERE "status" = 'RUNNING')
THEN 'PASS' ELSE 'FAIL' END;
SQL
  )
  if [[ "$result" != PASS ]]; then
    echo '[STOP] Scheduler/global automation/manual review or active-job safety check failed. Do not edit the database; verify the UI and running jobs.' >&2
    return 1
  fi
  echo '[PASS] Scheduler off, publication off, mandatory review on, no active jobs/scans. Existing 11F approval opt-in is preserved.'
}

echo '=== ACA LOCALE R4.8A.12A PRODUCTION ==='
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD^)" = "$BASE"
test "$(git log -1 --format=%s)" = "$SUBJECT"
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
test -z "$(git diff --name-only "$BASE" HEAD -- backend/prisma prisma)"
dc config --quiet
check_safety

echo '=== 1. VERIFIED BACKUP ==='
bash deploy/scripts/backup.sh

echo '=== 2. BUILD BACKEND AND WEB ==='
dc build backend web
check_safety
NEW_BACKEND=$(docker image inspect aca-locale-backend:latest --format '{{.Id}}')
NEW_WEB=$(docker image inspect aca-locale-web:latest --format '{{.Id}}')

echo '=== 3. ACTIVATE NEW IMAGES ==='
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

echo '=== 4. PRISMA AND UI MARKERS ==='
dc exec -T backend npx prisma migrate status
dc exec -T web sh -ec '
  for marker in "Revisione umana obbligatoria" "Ricarica configurazione salvata" "Copertura costi e andamento"; do
    grep -R -l -F "$marker" ./build/client/assets
  done
'
check_safety
git log -1 --oneline
echo '[PASS] ACA LOCALE R4.8A.12A DEPLOYED. Browser QA still required.'

#!/usr/bin/env bash
# Deploy R4.8A.12K, without activating publication.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
BASE=$(git rev-parse HEAD^)
test "$(git rev-parse HEAD^^)" = "$(git rev-parse e3b847d^{commit})"
test "$(git log -1 --format=%s "$BASE")" = 'feat(locale): redesign translation review studio (R4.8A.12J)'
test "$(git -c diff.algorithm=myers -c diff.context=3 -c diff.noprefix=false diff --no-ext-diff --no-textconv --binary --full-index HEAD^^ HEAD^ | sha256sum | cut -d' ' -f1)" = d0f582cf710ffe970ffe82fea5cd964ddfbc827502b875a757cc976c21d4ac2c
SUBJECT='feat(locale): explain scan eligibility and link Shopify resources (R4.8A.12K)'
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
    AND NOT EXISTS (SELECT 1 FROM "ShopSettings" WHERE "autoTranslate" OR "autoPublish" OR "enableAiReview" OR NOT "requireHumanReview")
    AND NOT EXISTS (SELECT 1 FROM "TranslationJob" WHERE "status" IN ('QUEUED','RUNNING'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationRun" WHERE "status" = 'RUNNING')
    AND NOT EXISTS (SELECT 1 FROM "TranslationJobItem" WHERE "aiReviewErrorMessage" = 'AI_REVIEW_IN_PROGRESS' AND "status" IN ('VALIDATED','NEEDS_REVIEW'))
THEN 'PASS' ELSE 'FAIL' END;
SQL
  )
  if [[ "$result" != PASS ]]; then
    echo '[STOP] Disable scheduler, strict approval, publication and global AI review; restore mandatory review, wait for active jobs/scans.' >&2
    return 1
  fi
  echo '[PASS] Automation and automatic AI review off; mandatory review on; jobs and scans idle.'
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
  (SELECT COUNT(*) FROM "TranslationUsageEvent") || '|' ||
  (SELECT COUNT(*) FROM "TranslationJobItem" WHERE "aiReviewedAt" IS NOT NULL);
SQL
}

# Verify glossary and historical review reports remain byte-identical.
glossary_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text,'[]')) FROM "GlossaryEntry" e;
SQL
}
review_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(jsonb_build_array(id,"aiReviewedAt","aiReviewScore","aiReviewPassed","aiReviewIssues","aiReviewSuggestedTranslation") ORDER BY id)::text,'[]')) FROM "TranslationJobItem";
SQL
}

echo '=== ACA LOCALE R4.8A.12K PRODUCTION ==='
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-list --parents -1 HEAD | wc -w)" -eq 2
test -z "$(git diff --name-only HEAD^ HEAD -- backend/prisma prisma backend/src/generated/prisma)"
test "$(git log -1 --format=%s)" = "$SUBJECT"
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
dc config --quiet
check_safety
BEFORE=$(counts)
GLOSSARY_BEFORE=$(glossary_signature)
REVIEW_BEFORE=$(review_signature)

echo '=== 1. VERIFIED BACKUP ==='
bash deploy/scripts/backup.sh

echo '=== 2. BUILD BACKEND AND WEB ==='
dc build backend web
check_safety
test "$(counts)" = "$BEFORE"
NEW_BACKEND=$(docker image inspect aca-locale-backend:latest --format '{{.Id}}')
NEW_WEB=$(docker image inspect aca-locale-web:latest --format '{{.Id}}')

echo '=== 3. ACTIVATE NEW IMAGES (NO NEW MIGRATION) ==='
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
test "$(review_signature)" = "$REVIEW_BEFORE"
dc exec -T backend sh -ec 'grep -R -l -F "Invalid availability scope." ./dist'
dc exec -T web sh -ec '
  grep -R -l -F "aca-availability" ./build/client/assets
  grep -R -l -F "Anteprima negozio" ./build/client/assets
  grep -R -l -F "aca-resource-links" ./build/client/assets
'
git log -1 --oneline
echo "[PASS] R4.8A.12K deployed. Published/approved items, audit, glossary and usage counts preserved: $BEFORE"
echo '[PASS] Automation remains OFF. No live AI call or Shopify mutation in deployment. QA-12K: check Scan, Jobs and Review before reactivating any automation.'

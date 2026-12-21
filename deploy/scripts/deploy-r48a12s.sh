#!/usr/bin/env bash
# Deploy R4.8A.12S, without activating publication.
set -Eeuo pipefail
trap 'echo "[STOP] Inspect failing step, compose status and migration status. Do not enable automation or repeat a Shopify mutation; no automatic rollback." >&2' ERR
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
test "$(git rev-parse HEAD^1^{tree})" = 'cd90fd54fc5282ea87c4aa199c49429ebe21b285'
test "$(git log -1 --format=%s HEAD^)" = 'feat(locale): add guided glossary review and manual exceptions (R4.8A.12R)'
SUBJECT='fix(locale): simplify smart glossary review and approval (R4.8A.12S)'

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
    AND NOT EXISTS (SELECT 1 FROM "ThemeTranslationDraft" WHERE "status" IN ('TRANSLATING','PUBLISHING'))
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

scan_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.id)::text,'[]')) FROM "TranslationState" s;
SQL
}
job_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(j) ORDER BY j.id)::text,'[]')) FROM "TranslationJob" j;
SQL
}

theme_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(d) ORDER BY d.id)::text,'[]')) FROM "ThemeTranslationDraft" d;
SQL
}
translation_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.id)::text,'[]')) FROM "TranslationJobItem" i;
SQL
}

workspace_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text,'[]')) FROM "TranslationWorkspaceEvent" e;
SQL
}

usage_signature() {
  sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text,'[]')) FROM "TranslationUsageEvent" e;
SQL
}

echo '=== ACA LOCALE R4.8A.12S PRODUCTION ==='
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-list --parents -1 HEAD | wc -w)" -eq 2
test -z "$(git diff --name-only HEAD^ HEAD -- prisma backend/prisma backend/src/generated/prisma)"
test "$(git log -1 --format=%s)" = "$SUBJECT"
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
dc config --quiet
check_safety
BEFORE=$(counts)
GLOSSARY_BEFORE=$(glossary_signature)
REVIEW_BEFORE=$(review_signature)
THEMES_BEFORE=$(theme_signature)
TRANSLATIONS_BEFORE=$(translation_signature)
WORKSPACE_BEFORE=$(workspace_signature)
USAGE_BEFORE=$(usage_signature)
STATES_BEFORE=$(scan_signature)
JOBS_BEFORE=$(job_signature)

echo '=== 1. VERIFIED BACKUP ==='
bash deploy/scripts/backup.sh

echo '=== 2. BUILD BACKEND AND WEB ==='
dc build backend web
check_safety
test "$(counts)" = "$BEFORE"
NEW_BACKEND=$(docker image inspect aca-locale-backend:latest --format '{{.Id}}')
NEW_WEB=$(docker image inspect aca-locale-web:latest --format '{{.Id}}')

echo '=== 3. VERIFY DATABASE SCHEMA (NO MIGRATION) ==='
dc exec -T backend npx prisma migrate status
check_safety
test "$(counts)" = "$BEFORE"
test "$(theme_signature)" = "$THEMES_BEFORE"
test "$(translation_signature)" = "$TRANSLATIONS_BEFORE"
test "$(workspace_signature)" = "$WORKSPACE_BEFORE"
test "$(usage_signature)" = "$USAGE_BEFORE"
test "$(scan_signature)" = "$STATES_BEFORE"
test "$(job_signature)" = "$JOBS_BEFORE"

echo '=== 4. ACTIVATE NEW IMAGES ==='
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

echo '=== 5. MIGRATION STATUS AND SAFETY VERIFICATION ==='
dc exec -T backend npx prisma migrate status
check_safety
test "$(counts)" = "$BEFORE"
test "$(glossary_signature)" = "$GLOSSARY_BEFORE"
test "$(review_signature)" = "$REVIEW_BEFORE"
test "$(theme_signature)" = "$THEMES_BEFORE"
test "$(translation_signature)" = "$TRANSLATIONS_BEFORE"
test "$(workspace_signature)" = "$WORKSPACE_BEFORE"
test "$(usage_signature)" = "$USAGE_BEFORE"
test "$(scan_signature)" = "$STATES_BEFORE"
test "$(job_signature)" = "$JOBS_BEFORE"
dc exec -T backend sh -ec 'grep -q -F "deterministic-v7-guided-review" ./dist/translation-validation/translation-validator.service.js; grep -q -F "matchingStructure" ./dist/translation-validation/guided-glossary-review.js'
dc exec -T web sh -ec '
  grep -R -l -F "Regole da verificare" ./build/client/assets
  grep -R -l -F "Conferma e verifica" ./build/client/assets
'
bash deploy/scripts/qa-r48a12s.sh
git log -1 --oneline
echo "[PASS] R4.8A.12S deployed. Translation state, jobs, published/approved items, audit, glossary and usage preserved: $BEFORE"
echo '[PASS] Automation remains OFF. No live AI call or Shopify mutation in deployment. QA-12S: Open a blocked review; verify group counts, automatic checks, next group, explicit approval and no publication. No batch revalidation or historical data changes during deployment.'

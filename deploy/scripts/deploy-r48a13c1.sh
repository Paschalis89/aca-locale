#!/usr/bin/env bash
# R4.8A.13C.1: additive AI review and quota consent; no Shopify writes.
set -Eeuo pipefail
trap 'echo "[STOP] 13C.1: errore alla riga $LINENO. Verifica stato container e migrazioni prima di riprendere. Nessun rollback automatico." >&2' ERR
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
git fetch origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
test "$(git log -1 --format=%s)" = 'feat(locale): add AI review and settings studio (R4.8A.13C.1)'
test "$(git log -1 --format=%s HEAD^1)" = 'feat(locale): add opt-in theme automation studio (R4.8A.13C)'
test "$(git -c diff.algorithm=myers -c diff.context=3 -c diff.noprefix=false diff --no-ext-diff --no-textconv --binary --full-index HEAD^1^1 HEAD^1 | sha256sum | cut -d' ' -f1)" = f2dbc9d705046342205c1961dd416e9fe641ac04bd853eafe3e9bf8c192d9aa5
dc() { docker compose --env-file deploy/.env.production -f docker-compose.production.yml "$@"; }
sql() {
  docker exec -i aca-locale-postgres sh -ec '
    export PGPASSWORD="$POSTGRES_PASSWORD"
    exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
  '
}
safety() {
  local result
  result=$(sql <<'SQL'
SELECT CASE WHEN
    EXISTS (SELECT 1 FROM "ShopSettings") AND EXISTS (SELECT 1 FROM "AutomationPolicy")
    AND NOT EXISTS (SELECT 1 FROM "AutomationPolicy" WHERE enabled OR "autoApprove" OR "autoPublish" OR "nextRunAt" IS NOT NULL OR "lockedUntil" IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM "ShopSettings" WHERE "autoTranslate" OR "autoPublish" OR "enableAiReview" OR NOT "requireHumanReview")
    AND NOT EXISTS (SELECT 1 FROM "TranslationJob" WHERE status IN ('QUEUED','RUNNING'))
    AND NOT EXISTS (SELECT 1 FROM "ThemeTranslationDraft" WHERE status IN ('TRANSLATING','PUBLISHING'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationRun" WHERE status = 'RUNNING')
    AND NOT EXISTS (SELECT 1 FROM "TranslationJobItem" WHERE "aiReviewErrorMessage" = 'AI_REVIEW_IN_PROGRESS' AND status IN ('VALIDATED','NEEDS_REVIEW'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationPublicationDecision" WHERE decision = 'IN_PROGRESS')
THEN 'PASS' ELSE 'FAIL' END;
SQL
)
  if [[ "$result" != PASS ]]; then echo '[STOP] Disattiva automazioni e IA automatica; attendi i lavori in corso e mantieni obbligatoria la revisione umana.' >&2; return 1; fi
}
signature() {
  sql <<'SQL'
SELECT 'jobs', md5(COALESCE(jsonb_agg(to_jsonb(j) ORDER BY id)::text,'[]')) FROM "TranslationJob" j
UNION ALL SELECT 'items', md5(COALESCE(jsonb_agg((to_jsonb(t)-'publicationActor') || CASE WHEN to_jsonb(t)->>'publicationActor' IS NOT NULL THEN jsonb_build_object('publicationActor',to_jsonb(t)->'publicationActor') ELSE '{}'::jsonb END ORDER BY id)::text,'[]')) FROM "TranslationJobItem" t
UNION ALL SELECT 'states', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationState" t
UNION ALL SELECT 'themes', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ThemeTranslationDraft" t
UNION ALL SELECT 'glossaries', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "Glossary" t
UNION ALL SELECT 'glossary', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "GlossaryEntry" t
UNION ALL SELECT 'runs', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationRun" t
UNION ALL SELECT 'usage', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationUsageEvent" t
UNION ALL SELECT 'workspace', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationWorkspaceEvent" t
UNION ALL SELECT 'approvals', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationApprovalDecision" t
UNION ALL SELECT 'publications', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationPublicationDecision" t
UNION ALL SELECT 'policies', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationPolicy" t
UNION ALL SELECT 'attempts', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ThemeAutomationAttempt" t
UNION ALL SELECT 'settings', md5(COALESCE(jsonb_agg(to_jsonb(t)-'enableThemeAiReview'-'aiReviewOnOpen'-'deeplQuotaFallback' ORDER BY id)::text,'[]')) FROM "ShopSettings" t
ORDER BY 1;
SQL
}

echo '=== 1. PREFLIGHT E BUILD ==='
dc config --quiet
# Reject drift or pending old migrations; only the 13C.1 migration can be pending.
EXPECTED_MIGRATIONS=$(find backend/prisma/migrations -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | grep -v '^20261223120000_ai_review_settings_studio$' | LC_ALL=C sort)
APPLIED_MIGRATIONS=$(sql <<'SQL'
SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL AND migration_name <> '20261223120000_ai_review_settings_studio' ORDER BY migration_name COLLATE "C";
SQL
)
if [[ "$EXPECTED_MIGRATIONS" != "$APPLIED_MIGRATIONS" ]]; then
  echo '[STOP] Storico migrazioni precedente non corrispondente; non applico modifiche.' >&2
  diff -u <(printf '%s\n' "$EXPECTED_MIGRATIONS") <(printf '%s\n' "$APPLIED_MIGRATIONS") || true
  exit 1
fi
safety
if [[ "$(sql <<'SQL'
SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='ShopSettings' AND column_name='enableThemeAiReview';
SQL
)" = 1 ]]; then
  test "$(sql <<'SQL'
SELECT count(*) FROM "ShopSettings" WHERE "enableThemeAiReview" OR "aiReviewOnOpen" OR "deeplQuotaFallback";
SQL
)" = 0
fi
dc build backend web
# Compare actual compiled files, not the image manifest ID (which differs
# from the platform-specific image ID reported by Docker on some versions).
artifact_hash() {
  local service="$1" directory="$2"
  docker run --rm --network none --entrypoint sh "aca-locale-$service:latest" -ec     'test -d "$1"; find "$1" -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum' sh "$directory"
}
BACKEND_HASH=$(artifact_hash backend dist)
WEB_HASH=$(artifact_hash web build)
test -n "$BACKEND_HASH"
test -n "$WEB_HASH"
safety
echo '=== 2. PAUSA E BACKUP VERIFICATO ==='
dc stop web backend
safety
BEFORE=$(signature)
bash deploy/scripts/backup.sh
test "$(signature)" = "$BEFORE"
echo '=== 3. MIGRAZIONE IMPOSTAZIONI IA E QUOTA ==='
dc run --rm --no-deps backend npx prisma migrate deploy
dc run --rm --no-deps backend npx prisma migrate status
test "$(sql <<'SQL'
SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='ShopSettings' AND column_name IN ('enableThemeAiReview','aiReviewOnOpen','deeplQuotaFallback') AND is_nullable='NO' AND data_type='boolean';
SQL
)" = 3
test "$(signature)" = "$BEFORE"
test "$(sql <<'SQL'
SELECT count(*) FROM "ShopSettings" WHERE "enableThemeAiReview" OR "aiReviewOnOpen" OR "deeplQuotaFallback";
SQL
)" = 0
safety
echo '=== 4. ATTIVAZIONE 13C.1 ==='
dc up -d --no-deps --force-recreate --wait --wait-timeout 300 backend web
for SERVICE in backend web; do
  test "$(docker inspect "aca-locale-$SERVICE" --format '{{.State.Health.Status}}')" = healthy
  echo "[PASS] $SERVICE healthy"
done
test "$(dc exec -T backend sh -ec 'find dist -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum')" = "$BACKEND_HASH"
test "$(dc exec -T web sh -ec 'find build -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum')" = "$WEB_HASH"
dc exec -T backend sh -ec 'test -s dist/translation-jobs/store-content-scope.js; grep -q "selectedStoreResourceIds" dist/translation-jobs/translation-jobs.service.js; grep -q "inspectField" dist/translation-jobs/translation-jobs.service.js; grep -q "resourceSummary" dist/translation-jobs/translation-jobs.service.js'
dc exec -T web sh -ec 'grep -R -l -F "aca-ts-resource-row" build/client/assets; grep -R -l -F "aca-ts-field-group" build/client/assets; grep -R -l -F "aca-theme-job-focus" build/client/assets; grep -R -l -F "aca-sc-compare-translated" build/client/assets; grep -R -l -F "aca-sc-compare-mode" build/client/assets; grep -R -l -F "aca-sc-inspector" build/client/assets; grep -R -l -F "aca-scan-loading" build/client/assets; grep -R -l -F "aca-sc-preview-groups" build/client/assets; grep -R -l -F "aca-ts-tool-nav" build/client/assets; grep -R -l -F "aca-sc-preview-panel" build/client/assets; grep -R -l -F "aca-store-content-studio" build/client/assets; grep -R -l -F "shopifyResourceIds" build/client/assets; grep -R -l -F "aca-ts-developer-tools" build/client/assets; grep -R -l -F "aca-ts-expanded-field" build/client/assets; grep -R -l -F "AcaThemeStudioCatalog" build/server; grep -R -l -F "AcaThemeStudioParentEvidence" build/server; grep -R -l -F "aca-jx-list" build/client/assets; grep -R -l -F "aca-jx-detail" build/client/assets; grep -R -l -F "aca-jx-field" build/client/assets; grep -R -l -F "aca-jx-resource-head-store" build/client/assets; grep -R -l -F "PRODUCT_NO_ONLINE_STORE_URL" build/server'
dc exec -T backend sh -ec 'test -s dist/translation-jobs/discarded-reopen-proof.js; test -s dist/translation-validation/review-glossary-marks.js; grep -q REOPEN_DISCARDED dist/translation-jobs/theme-draft-translation.service.js; grep -q reviewOne dist/translation-jobs/translation-jobs.controller.js'
dc exec -T web sh -ec 'grep -R -l -F "aca-ry-list" build/client/assets; grep -R -l -F "aca-ry-protected" build/client/assets; grep -R -l -F "AcaStoreReopenSource" build/server'
dc exec -T backend sh -ec 'grep -q PUBLICATION_ATTENTION dist/translation-jobs/translation-jobs.service.js; grep -q manualStudio dist/translation-publication/translation-publication.service.js'
dc exec -T web sh -ec 'grep -R -l -F "aca-pz-list" build/client/assets; grep -R -l -F "aca-pz-detail" build/client/assets; grep -R -l -F "PREFLIGHT_CHANGED" build/server; grep -R -l -F "publication-preflight" build/server'
test "$(signature)" = "$BEFORE"
safety
echo '[PASS] Compilati in esecuzione e dati protetti invariati.'
dc ps -a
bash deploy/scripts/qa-r48a13c1.sh
git log -1 --oneline
echo '[PASS] 13C.1 deploy completato. Nessuna chiamata a pagamento o pubblicazione Shopify eseguita.'

#!/usr/bin/env bash
# R4.8A.13D.6: SEO Intelligence; additive migration.
set -Eeuo pipefail
trap 'echo "[STOP] 13D.6: errore alla riga $LINENO. Verifica stato container e backup prima di riprendere. Nessun rollback automatico." >&2' ERR
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
git fetch origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
test "$(git log -1 --format=%s)" = 'feat(locale): ACA SEO AI Advisor (R4.8A.13D.6)'
test "$(git log -1 --format=%s HEAD^1)" = 'feat(locale): Google Search Console read-only integration (R4.8A.13D.5)'
test "$(git -c diff.algorithm=myers -c diff.context=3 -c diff.noprefix=false diff --no-ext-diff --no-textconv --binary --full-index HEAD~2 HEAD~1 | sha256sum | cut -d' ' -f1)" = ebedd0dfe9ddb362418545d48aca23ca2c1bb72f41755f4e67e3dc5db842fab9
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
    AND NOT EXISTS (SELECT 1 FROM "ShopSettings" WHERE "autoTranslate" OR "autoPublish" )
    AND NOT EXISTS (SELECT 1 FROM "ThemeManualBatch" WHERE state IN ('QUEUED','RUNNING'))
    AND NOT EXISTS (SELECT 1 FROM "TranslationJob" WHERE status IN ('QUEUED','RUNNING'))
    AND NOT EXISTS (SELECT 1 FROM "ThemeTranslationDraft" WHERE status IN ('TRANSLATING','PUBLISHING'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationRun" WHERE status = 'RUNNING')
    AND NOT EXISTS (SELECT 1 FROM "TranslationJobItem" WHERE "aiReviewErrorMessage" = 'AI_REVIEW_IN_PROGRESS' AND status IN ('VALIDATED','NEEDS_REVIEW'))
    AND NOT EXISTS (SELECT 1 FROM "AutomationPublicationDecision" WHERE decision = 'IN_PROGRESS')
THEN 'PASS' ELSE 'FAIL' END;
SQL
)
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"SeoOptimizationAnalysis"') IS NOT NULL;
SQL
)" == t ]]; then
    test "$(sql <<'SQL'
SELECT count(*) FROM "SeoOptimizationAnalysis" WHERE status='RUNNING' AND "createdAt">now()-interval '2 minutes';
SQL
)" = 0
  fi
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"SeoTechnicalAuditRun"') IS NOT NULL;
SQL
)" == t ]]; then
    test "$(sql <<'SQL'
SELECT count(*) FROM "SeoTechnicalAuditRun"
WHERE (status='RUNNING' AND "claimedAt" IS NULL AND "updatedAt">now()-interval '15 minutes')
OR ("claimedAt">now()-interval '90 seconds');
SQL
)" = 0
  fi
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"SeoKeywordStrategyRun"') IS NOT NULL;
SQL
)" == t ]]; then
    test "$(sql <<'SQL'
SELECT count(*) FROM "SeoKeywordStrategyRun" WHERE status='RUNNING' AND "createdAt">now()-interval '2 minutes';
SQL
)" = 0
  fi
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"GscConnection"') IS NOT NULL;
SQL
)" == t ]]; then
    test "$(sql <<'SQL'
SELECT count(*) FROM "GscConnection" WHERE enabled;
SQL
)" = 0
    test "$(sql <<'SQL'
SELECT count(*) FROM "GscReport" WHERE status='RUNNING' AND "createdAt">now()-interval '5 minutes';
SQL
)" = 0
  fi
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"SeoIntelligencePolicy"') IS NOT NULL;
SQL
)" == t ]]; then
    test "$(sql <<'SQL'
SELECT count(*) FROM "SeoIntelligencePolicy" WHERE enabled OR "nextRunAt" IS NOT NULL;
SQL
)" = 0
    test "$(sql <<'SQL'
SELECT count(*) FROM "SeoIntelligenceRun" WHERE status='RUNNING' AND "createdAt">now()-interval '3 minutes';
SQL
)" = 0
  fi
  if [[ "$result" != PASS ]]; then echo '[STOP] Disattiva scheduler e approvazione/pubblicazione automatica; attendi i lavori e analisi in corso. Non usare ACA Locale durante il deploy.' >&2; return 1; fi
}
signature() {
  sql <<'SQL'
SELECT 'jobs', md5(COALESCE(jsonb_agg(to_jsonb(j) ORDER BY id)::text,'[]')) FROM "TranslationJob" j
UNION ALL SELECT 'items', md5(COALESCE(jsonb_agg((to_jsonb(t)-'publicationActor') || CASE WHEN to_jsonb(t)->>'publicationActor' IS NOT NULL THEN jsonb_build_object('publicationActor',to_jsonb(t)->'publicationActor') ELSE '{}'::jsonb END ORDER BY id)::text,'[]')) FROM "TranslationJobItem" t
UNION ALL SELECT 'states', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationState" t
UNION ALL SELECT 'theme_batches', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ThemeManualBatch" t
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
UNION ALL SELECT 'settings', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ShopSettings" t
UNION ALL SELECT 'fields', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationField" t
UNION ALL SELECT 'resources', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationResource" t
UNION ALL SELECT 'pricing', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY "shopId")::text,'[]')) FROM "UsagePricingProfile" t

UNION ALL SELECT 'gsc_connection', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY "shopId")::text,'[]')) FROM "GscConnection" t
UNION ALL SELECT 'gsc_oauth', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY "ticketHash")::text,'[]')) FROM "GscOAuthAttempt" t
UNION ALL SELECT 'gsc_reports', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "GscReport" t
UNION ALL SELECT 'gsc_days', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY "shopId",property,day)::text,'[]')) FROM "GscDay" t
UNION ALL SELECT 'gsc_inspections', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "GscInspection" t
UNION ALL SELECT 'gsc_links', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY "shopId","resourceId",locale)::text,'[]')) FROM "GscResourceLink" t
UNION ALL SELECT 'ai_config', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AiConfiguration" t
UNION ALL SELECT 'ai_budget', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY "shopId")::text,'[]')) FROM "AiBudgetProfile" t
ORDER BY 1;
SQL
}

echo '=== 1. PREFLIGHT E BUILD ==='
dc config --quiet
# Only the new additive SEO Intelligence migration is allowed.
EXPECTED_MIGRATIONS=$(find backend/prisma/migrations -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | LC_ALL=C sort)
APPLIED_MIGRATIONS=$(sql <<'SQL'
SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C";
SQL
)
NEW_MIGRATION=20261224010000_seo_intelligence
PREVIOUS_MIGRATIONS=$(printf '%s\n' "$EXPECTED_MIGRATIONS" | grep -Fxv "$NEW_MIGRATION")
test "$(sql <<'SQL'
SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL;
SQL
)" = 0
if [[ "$EXPECTED_MIGRATIONS" != "$APPLIED_MIGRATIONS" && "$PREVIOUS_MIGRATIONS" != "$APPLIED_MIGRATIONS" ]]; then
  echo '[STOP] Storico migrazioni precedente non corrispondente; non applico modifiche.' >&2
  diff -u <(printf '%s\n' "$EXPECTED_MIGRATIONS") <(printf '%s\n' "$APPLIED_MIGRATIONS") || true
  exit 1
fi
test "$(sql <<'SQL'
SELECT to_regclass('"SeoOptimizationAnalysis"') IS NOT NULL AND to_regclass('"SeoTechnicalAuditRun"') IS NOT NULL;
SQL
)" = t
safety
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
seo_signature() {
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"SeoOptimizationAnalysis"') IS NOT NULL;
SQL
)" == t ]]; then
    sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "SeoOptimizationAnalysis" t;
SQL
  else
    printf 'd751713988987e9331980363e24189ce\n'
  fi
}
audit_signature() {
  if [[ "$(sql <<'SQL'
SELECT to_regclass('"SeoTechnicalAuditRun"') IS NOT NULL;
SQL
)" == t ]]; then
    sql <<'SQL'
SELECT md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "SeoTechnicalAuditRun" t;
SQL
  else
    printf 'd751713988987e9331980363e24189ce\n'
  fi
}
SEO_BEFORE=$(seo_signature)
AUDIT_BEFORE=$(audit_signature)
keyword_signature() {
  local table="$1"
  case "$table" in
    SeoKeywordMapping|SeoKeywordStrategyRun|SeoIntelligencePolicy|SeoIntelligenceRun|SeoIntelligenceTask) ;;
    *) return 1 ;;
  esac
  if [[ "$(printf "SELECT to_regclass('\"%s\"') IS NOT NULL;\n" "$table" | sql)" == t ]]; then
    printf "SELECT md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM \"%s\" t;\n" "$table" | sql
  else
    printf 'd751713988987e9331980363e24189ce\n'
  fi
}
MAPPING_BEFORE=$(keyword_signature SeoKeywordMapping)
STRATEGY_BEFORE=$(keyword_signature SeoKeywordStrategyRun)
ADVISOR_POLICY_BEFORE=$(keyword_signature SeoIntelligencePolicy)
ADVISOR_RUN_BEFORE=$(keyword_signature SeoIntelligenceRun)
ADVISOR_TASK_BEFORE=$(keyword_signature SeoIntelligenceTask)
bash deploy/scripts/backup.sh
test "$(signature)" = "$BEFORE"
test "$(seo_signature)" = "$SEO_BEFORE"
test "$(audit_signature)" = "$AUDIT_BEFORE"
test "$(keyword_signature SeoKeywordMapping)" = "$MAPPING_BEFORE"
test "$(keyword_signature SeoKeywordStrategyRun)" = "$STRATEGY_BEFORE"
test "$(keyword_signature SeoIntelligencePolicy)" = "$ADVISOR_POLICY_BEFORE"
test "$(keyword_signature SeoIntelligenceRun)" = "$ADVISOR_RUN_BEFORE"
test "$(keyword_signature SeoIntelligenceTask)" = "$ADVISOR_TASK_BEFORE"
echo '=== 3. ATTIVAZIONE 13D.6 (migrazione additiva) ==='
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
test "$(seo_signature)" = "$SEO_BEFORE"
test "$(audit_signature)" = "$AUDIT_BEFORE"
test "$(keyword_signature SeoKeywordMapping)" = "$MAPPING_BEFORE"
test "$(keyword_signature SeoKeywordStrategyRun)" = "$STRATEGY_BEFORE"
test "$(keyword_signature SeoIntelligencePolicy)" = "$ADVISOR_POLICY_BEFORE"
test "$(keyword_signature SeoIntelligenceRun)" = "$ADVISOR_RUN_BEFORE"
test "$(keyword_signature SeoIntelligenceTask)" = "$ADVISOR_TASK_BEFORE"
test "$(sql <<'SQL'
SELECT to_regclass('"SeoTechnicalAuditRun"') IS NOT NULL AND to_regclass('"SeoKeywordMapping"') IS NOT NULL AND to_regclass('"SeoKeywordStrategyRun"') IS NOT NULL;
SQL
)" = t
dc exec -T backend sh -ec 'test -s dist/translation-jobs/seo-audit.controller.js; test -s dist/translation-jobs/seo-audit.service.js; test -s dist/translation-jobs/seo-audit-http.js'
dc exec -T web sh -ec 'grep -R -l -F aca-13d3-seo-audit build/client/assets; grep -R -l -F LOCALE_URL_AMBIGUOUS build/server; grep -R -l -F aca-13d4-keywords build/client/assets; grep -R -l -F /api/backend/seo-keywords build/client/assets'
dc exec -T backend sh -ec 'test -s dist/translation-jobs/seo-keyword.controller.js; test -s dist/translation-jobs/seo-keyword.service.js; grep -q editorialKeywordContext dist/translation-jobs/seo-advisor.service.js'
test "$(sql <<'SQL'
SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C";
SQL
)" = "$EXPECTED_MIGRATIONS"
safety
echo '[PASS] Compilati in esecuzione e dati protetti invariati.'
dc ps -a
bash deploy/scripts/qa-r48a13d6.sh
git log -1 --oneline
echo '[PASS] 13D.6 deploy completato. Nessuna chiamata a pagamento o pubblicazione Shopify eseguita.'

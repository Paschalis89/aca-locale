#!/usr/bin/env bash
# R4.8A.13D.4.1: UI-only web deployment. No backend rebuild or new migration.
set -Eeuo pipefail
trap 'echo "[STOP] 13D.4.1: errore alla riga $LINENO. Verifica stato container e backup prima di riprendere. Nessun rollback automatico." >&2' ERR
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
git fetch origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
test "$(git log -1 --format=%s)" = 'fix(locale): polish international SEO layout (R4.8A.13D.4.1)'
test "$(git log -1 --format=%s HEAD^1)" = 'feat(locale): international keyword and SEO strategy (R4.8A.13D.4)'
test "$(git rev-parse HEAD~2)" = dd8840178abcd5bf4d59e3cb10167dc246e0eff9
test "$(git -c diff.algorithm=myers -c diff.context=3 -c diff.noprefix=false diff --no-ext-diff --no-textconv --binary --full-index HEAD~2 HEAD~1 | sha256sum | cut -d' ' -f1)" = ae70532a2d361c4c2eb9eaf5f32f2ca4ba36c2a8046f232073cd9d6163fea492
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
ORDER BY 1;
SQL
}

echo '=== 1. PREFLIGHT WEB ==='
dc config --quiet
EXPECTED_MIGRATIONS=$(find backend/prisma/migrations -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | LC_ALL=C sort)
applied_migrations() {
 sql <<'SQL'
SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C";
SQL
}
test "$(applied_migrations)" = "$EXPECTED_MIGRATIONS"
test "$(sql <<'SQL'
SELECT to_regclass('"SeoOptimizationAnalysis"') IS NOT NULL AND to_regclass('"SeoTechnicalAuditRun"') IS NOT NULL AND to_regclass('"SeoKeywordMapping"') IS NOT NULL AND to_regclass('"SeoKeywordStrategyRun"') IS NOT NULL;
SQL
)" = t
test "$(sql <<'SQL'
SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL;
SQL
)" = 0
test "$(docker inspect aca-locale-backend --format '{{.State.Health.Status}}')" = healthy
BACKEND_ID=$(docker inspect aca-locale-backend --format '{{.Id}}|{{.State.StartedAt}}')
safety
dc build web
WEB_HASH=$(docker run --rm --network none --entrypoint sh aca-locale-web:latest -ec 'test -d build; find build -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum')
test -n "$WEB_HASH"
safety
echo '=== 2. PAUSA WEB E BACKUP ==='
dc stop web
safety
BEFORE=$(signature)
seo_signature() {
 sql <<'SQL'
SELECT 'advisor',md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "SeoOptimizationAnalysis" t
UNION ALL SELECT 'audit',md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "SeoTechnicalAuditRun" t
ORDER BY 1;
SQL
}
SEO_BEFORE=$(seo_signature)
keyword_signature() {
  local table="$1"
  case "$table" in
    SeoKeywordMapping|SeoKeywordStrategyRun) ;;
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
bash deploy/scripts/backup.sh
test "$(signature)" = "$BEFORE"
test "$(seo_signature)" = "$SEO_BEFORE"
test "$(keyword_signature SeoKeywordMapping)" = "$MAPPING_BEFORE"
test "$(keyword_signature SeoKeywordStrategyRun)" = "$STRATEGY_BEFORE"
echo '=== 3. DEPLOY SOLO WEB ==='
dc up -d --no-deps --force-recreate --wait --wait-timeout 300 web
test "$(docker inspect aca-locale-web --format '{{.State.Health.Status}}')" = healthy
test "$(docker inspect aca-locale-backend --format '{{.State.Health.Status}}')" = healthy
test "$(docker inspect aca-locale-backend --format '{{.Id}}|{{.State.StartedAt}}')" = "$BACKEND_ID"
test "$(dc exec -T web sh -ec 'find build -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum')" = "$WEB_HASH"
dc exec -T web sh -ec 'grep -R -l -F aca-13d41-seo-header build/client/assets; grep -R -l -F aca-13d41-action-plan build/client/assets; grep -R -l -F "Dati acquisiti da Shopify Admin" build/client/assets'
test "$(applied_migrations)" = "$EXPECTED_MIGRATIONS"
test "$(signature)" = "$BEFORE"
test "$(seo_signature)" = "$SEO_BEFORE"
test "$(keyword_signature SeoKeywordMapping)" = "$MAPPING_BEFORE"
test "$(keyword_signature SeoKeywordStrategyRun)" = "$STRATEGY_BEFORE"
safety
bash deploy/scripts/qa-r48a13d4.sh
dc ps -a
echo '[PASS] 13D.4.1 deploy completato. Backend invariato; nessuna nuova migrazione o chiamata a pagamento.'

#!/usr/bin/env bash
# R4.8A.13B: web-only rebuild; preserve backend, configuration and translation data.
set -Eeuo pipefail
trap 'echo "[STOP] 13B: errore alla riga $LINENO. Verifica stato container e log prima di riprendere. Nessun rollback automatico." >&2' ERR
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
git fetch origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
test "$(git log -1 --format=%s)" = 'feat(locale): restyle markets and languages and simplify automation copy (R4.8A.13B)'
test "$(git log -1 --format=%s HEAD^1)" = 'feat(locale): add automation studio and provenance badges (R4.8A.13A)'
test "$(git log -1 --format=%s HEAD^1^1)" = 'feat(locale): add unified publication studio and safe preflight (R4.8A.12Z)'
test "$(git rev-parse --short=7 HEAD^1^1^1)" = c10b314
test "$(git rev-parse HEAD^1^1^1^{tree})" = 2c6be817fb886f749ade9526fd86a60e533b329e
diff_full() {
  git -c diff.algorithm=myers -c diff.context=3 -c diff.noprefix=false diff --no-ext-diff --no-textconv --binary --full-index "$@"
}
test "$(diff_full HEAD^1^1 HEAD^1 | sha256sum | cut -d' ' -f1)" = f75fceb6399fc017c017955352dcd8b624bf44baa9ddd8c397f526826b164a81
test "$(diff_full HEAD^1^1^1 HEAD^1^1 | sha256sum | cut -d' ' -f1)" = a6e642e2c6a2b3fa3ab37df538cdb9ae8238f735370c88a035a0b94e6cb62301
git diff --quiet HEAD^1 HEAD -- backend prisma Dockerfile docker-compose.production.yml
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
UNION ALL SELECT 'items', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationJobItem" t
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
UNION ALL SELECT 'settings', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ShopSettings" t
UNION ALL SELECT 'shop-languages', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ShopLanguage" t
UNION ALL SELECT 'shop-markets', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ShopMarket" t
ORDER BY 1;
SQL
}

echo '=== 1. PREFLIGHT E BUILD WEB ==='
dc config --quiet
for service in backend web; do
  test "$(docker inspect "aca-locale-$service" --format '{{.State.Health.Status}}')" = healthy
done
# All migrations including 13A must already be applied; no PostgreSQL migration here.
EXPECTED_MIGRATIONS=$(find backend/prisma/migrations -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | LC_ALL=C sort)
APPLIED_MIGRATIONS=$(sql <<'SQL'
SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name COLLATE "C";
SQL
)
if [[ "$EXPECTED_MIGRATIONS" != "$APPLIED_MIGRATIONS" ]]; then
  echo '[STOP] Storico migrazioni non corrispondente; completare la 13A prima del deploy.' >&2
  diff -u <(printf '%s\n' "$EXPECTED_MIGRATIONS") <(printf '%s\n' "$APPLIED_MIGRATIONS") || true
  exit 1
fi
safety
BACKEND_ID=$(docker inspect aca-locale-backend --format '{{.Id}}')
dc build web
WEB_HASH=$(docker run --rm --network none --entrypoint sh aca-locale-web:latest -ec 'test -d build; find build -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum')
test -n "$WEB_HASH"
safety
echo '=== 2. PAUSA E BACKUP ==='
dc stop web backend
safety
BEFORE=$(signature)
bash deploy/scripts/backup.sh
test "$(signature)" = "$BEFORE"
echo '=== 3. RIAVVIO BACKEND ESISTENTE E ATTIVAZIONE WEB ==='
dc start backend
for attempt in $(seq 1 60); do
  if [[ "$(docker inspect aca-locale-backend --format '{{.State.Health.Status}}')" == healthy ]]; then break; fi
  sleep 5
done
test "$(docker inspect aca-locale-backend --format '{{.State.Health.Status}}')" = healthy
test "$(docker inspect aca-locale-backend --format '{{.Id}}')" = "$BACKEND_ID"
dc up -d --no-deps --force-recreate --wait --wait-timeout 300 web
test "$(docker inspect aca-locale-web --format '{{.State.Health.Status}}')" = healthy
test "$(dc exec -T web sh -ec 'find build -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum')" = "$WEB_HASH"
test "$(signature)" = "$BEFORE"
safety
echo '[PASS] Dati protetti invariati. Backend non ricostruito.'
dc ps -a
bash deploy/scripts/qa-r48a13b.sh
git log -1 --oneline
echo '[PASS] 13B deploy completato. Nessuna chiamata a pagamento o pubblicazione Shopify eseguita.'

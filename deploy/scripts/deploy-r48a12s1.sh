#!/usr/bin/env bash
# Migration-only hotfix for standard manual revision; no Shopify calls.
set -Eeuo pipefail
trap 'echo "[STOP] 12S.1: errore alla riga $LINENO. Verifica stato container e migrazioni prima di riprendere. Nessun rollback automatico." >&2' ERR
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-parse --short=7 HEAD^1)" = 09e55d4
test "$(git rev-parse HEAD^1^{tree})" = 3f8eb9639a454cc721d40d7e1992ec31284b5d90
test "$(git log -1 --format=%s)" = 'fix(locale): repair standard revision audit constraints (R4.8A.12S.1)'
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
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
UNION ALL SELECT 'usage', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationUsageEvent" t
UNION ALL SELECT 'workspace', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "TranslationWorkspaceEvent" t
UNION ALL SELECT 'approvals', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationApprovalDecision" t
UNION ALL SELECT 'publications', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationPublicationDecision" t
UNION ALL SELECT 'policies', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "AutomationPolicy" t
UNION ALL SELECT 'settings', md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'[]')) FROM "ShopSettings" t
ORDER BY 1;
SQL
}
echo '=== 12S.1: PREFLIGHT E BUILD BACKEND ==='
dc config --quiet
safety
dc build backend
NEW_BACKEND=$(docker image inspect aca-locale-backend:latest --format '{{.Id}}')
safety
echo '=== BACKUP VERIFICATO E PAUSA APPLICAZIONE ==='
bash deploy/scripts/backup.sh
dc stop web backend
safety
BEFORE=$(signature)
echo '=== MIGRAZIONE ADDITIVA ==='
dc run --rm --no-deps backend npx prisma migrate deploy
test "$(signature)" = "$BEFORE"
safety
echo '[PASS] Tutti i dati protetti invariati.'
echo '=== RIPRISTINO APPLICAZIONE ==='
dc up -d --no-deps --wait --wait-timeout 300 backend web
dc exec -T backend npx prisma migrate status
test "$(docker inspect aca-locale-backend --format '{{.Image}}')" = "$NEW_BACKEND"
for SERVICE in backend web; do
  test "$(docker inspect "aca-locale-$SERVICE" --format '{{.State.Health.Status}}')" = healthy
done
bash deploy/scripts/qa-r48a12s1.sh
echo '[PASS] 12S.1 deploy completato. Riprova Riapri in revisione su un articolo, senza pubblicare.'

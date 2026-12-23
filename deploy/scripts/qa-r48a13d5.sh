#!/usr/bin/env bash
# Read-only post-deploy verification without requests to Google, AI or Shopify.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'grep -R -l -F aca-13d5-gsc build/client/assets; grep -R -l -F /api/backend/gsc build/client/assets; grep -R -l -F gsc/callback build/server'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/gsc.controller.js; test -s dist/translation-jobs/gsc.service.js; grep -q googleSearchContext dist/translation-jobs/seo-advisor.service.js'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT 'connections', count(*) FROM "GscConnection";
SELECT 'reports', count(*) FROM "GscReport";
SELECT 'daily', count(*) FROM "GscDay";
SELECT 'inspections', count(*) FROM "GscInspection";
SELECT 'links', count(*) FROM "GscResourceLink";
SELECT 'attempts', count(*) FROM "GscOAuthAttempt";
SQL
bash deploy/scripts/qa-r48a13d4.sh
echo '[PASS] 13D.5 QA tecnica in sola lettura.'

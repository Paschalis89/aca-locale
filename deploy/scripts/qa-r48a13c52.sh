#!/usr/bin/env bash
# Read-only smoke QA; no provider call or Shopify mutation.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/theme-manual-batch.service.js; grep -q manualBatch dist/translation-jobs/theme-translation-drafts.service.js'
docker exec aca-locale-web sh -ec 'grep -R -l -F "AcaThemeManualBatchVerify" build/server; grep -R -l -F "aca-13c52-batch" build/client/assets'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT state, count(*) FROM "ThemeManualBatch" GROUP BY state ORDER BY state;
SQL
bash deploy/scripts/qa-r48a13c51.sh
echo '[PASS] 13C.5.2 QA tecnica in sola lettura.'

#!/usr/bin/env bash
# Read-only smoke QA; no public crawling, provider requests or Shopify edits.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'grep -R -l -F aca-13d3-seo-audit build/client/assets; grep -R -l -F /api/backend/seo-audit build/client/assets'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/seo-audit.controller.js; test -s dist/translation-jobs/seo-audit.service.js; test -s dist/translation-jobs/seo-audit-http.js'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT count(*) AS saved_technical_audits FROM "SeoTechnicalAuditRun";
SQL
bash deploy/scripts/qa-r48a13d23.sh
echo '[PASS] 13D.3 QA tecnica in sola lettura.'

#!/usr/bin/env bash
# Read-only smoke QA; no provider call or Shopify mutation.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13d2-seo-advisor aca-13d2-targeted-scan; do grep -R -l -F "$marker" build/client/assets; done; grep -R -l -F AcaSeoScanLocales build/server'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/seo-advisor.service.js; test -s dist/translation-jobs/seo-advisor.controller.js; grep -q SEO_OPTIMIZATION dist/translation-jobs/seo-advisor.service.js'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT count(*) AS saved_seo_analyses FROM "SeoOptimizationAnalysis";
SELECT 'SEO_OPTIMIZATION'::"TranslationUsageStage";
SQL
bash deploy/scripts/qa-r48a13d1.sh
echo '[PASS] 13D.2 QA tecnica in sola lettura.'

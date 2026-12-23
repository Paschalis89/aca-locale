#!/usr/bin/env bash
# Read-only post-deploy smoke checks: no calls to providers, Shopify, or public pages.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'grep -R -l -F aca-13d4-keywords build/client/assets; grep -R -l -F /api/backend/seo-keywords build/client/assets'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/seo-keyword.controller.js; test -s dist/translation-jobs/seo-keyword.service.js; grep -q editorialKeywordContext dist/translation-jobs/seo-advisor.service.js'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT count(*) AS keyword_mappings FROM "SeoKeywordMapping";
SELECT count(*) AS keyword_strategy_runs FROM "SeoKeywordStrategyRun";
SELECT 'SEO_KEYWORD_STRATEGY'::"TranslationUsageStage";
SQL
bash deploy/scripts/qa-r48a13d3.sh
echo '[PASS] 13D.4 QA tecnica in sola lettura.'

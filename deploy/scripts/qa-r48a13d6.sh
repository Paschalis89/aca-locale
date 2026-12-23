#!/usr/bin/env bash
# Read-only post-deploy verification without requests to Google, AI or Shopify.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'grep -R -l -F aca-13d6-advisor build/client/assets; grep -R -l -F /api/backend/seo-intelligence build/client/assets'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/seo-intelligence.controller.js; test -s dist/translation-jobs/seo-intelligence.service.js; test -s dist/translation-jobs/seo-intelligence-source.js'
docker exec -i aca-locale-postgres sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT 'SEO_INTELLIGENCE'::"TranslationUsageStage";
SELECT 'policies', count(*) FROM "SeoIntelligencePolicy";
SELECT 'scheduler_enabled', count(*) FROM "SeoIntelligencePolicy" WHERE enabled;
SELECT 'runs', count(*) FROM "SeoIntelligenceRun";
SELECT 'tasks', count(*) FROM "SeoIntelligenceTask";
SQL
bash deploy/scripts/qa-r48a13d5.sh
echo '[PASS] 13D.6 QA tecnica in sola lettura.'

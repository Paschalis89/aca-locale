#!/usr/bin/env bash
# Read-only smoke QA, never run translation, paid AI or Shopify mutations.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13c5-keyword-row aca-13c5-model-table aca-13c5-forecast; do grep -R -l -F "$marker" build/client/assets; done'
docker exec aca-locale-backend sh -ec 'grep -q KEYWORD_AI_RATE_LIMIT dist/glossary/keyword-intelligence.service.js; grep -q modelObservations dist/translation-jobs/translation-jobs.service.js; grep -q sourceVerifiedAt dist/translation-jobs/workspace-lifecycle.service.js; grep -q GLOSSARY_VALIDATION_CHANGED dist/translation-publication/translation-publication.service.js'
bash deploy/scripts/qa-r48a13c4.sh
echo '[PASS] 13C.5 QA tecnica in sola lettura.'

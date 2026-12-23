#!/usr/bin/env bash
# Read-only smoke QA; no translation, AI or Shopify publication requests.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13c4-review-toolbar aca-13c4-saved-review aca-13c4-catalog-price; do grep -R -l -F "$marker" build/client/assets; done'
docker exec aca-locale-backend sh -ec 'grep -q "exclusively in Italian (it-IT)" dist/translation-review/ai-translation-reviewer.service.js; grep -q "historical" dist/translation-jobs/workspace-lifecycle.service.js'
bash deploy/scripts/qa-r48a13c3.sh
echo '[PASS] 13C.4 QA tecnica in sola lettura.'

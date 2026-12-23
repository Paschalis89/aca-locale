#!/usr/bin/env bash
# Read-only smoke QA: no provider spend or Shopify writes.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-backend sh -ec 'grep -q enableThemeAiReview dist/translation-jobs/theme-ai-review.service.js; grep -q aiReviewOnOpen dist/translation-review/translation-review-executor.service.js; grep -q DeepLQuotaExceededError dist/translation-engine/translation-executor.service.js'
docker exec aca-locale-web sh -ec 'for marker in aca-13c1-tabs aca-13c1-provider aca-13c1-suggestion aca-13c1-quota; do grep -R -l -F "$marker" build/client/assets; done'
bash deploy/scripts/qa-r48a13c.sh
echo '[PASS] 13C.1 QA tecnica in sola lettura.'

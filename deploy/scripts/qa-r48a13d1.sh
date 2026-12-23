#!/usr/bin/env bash
# Read-only smoke QA; no provider call or Shopify mutation.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13d1-seo-overview aca-13d1-seo-resource aca-13d1-seo-detail aca-13d1-seo-lab; do grep -R -l -F "$marker" build/client/assets; done'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/seo-studio.service.js'
bash deploy/scripts/qa-r48a13c53.sh
echo '[PASS] 13D.1 QA tecnica in sola lettura.'

#!/usr/bin/env bash
# Read-only smoke QA, never run translation, paid AI or Shopify mutations.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-keyword-studio aca-keyword-metrics aca-keyword-table aca-keyword-segments aca-keyword-ai-meta aca-scan-loading; do grep -R -l -F "$marker" build/client/assets; done'
bash deploy/scripts/qa-r48a13c5.sh
echo '[PASS] 13C.5.1 QA tecnica in sola lettura.'

#!/usr/bin/env bash
# Read-only smoke QA; no translation, AI or Shopify publication requests.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13c2-review aca-13c2-settings-optins aca-13c2-batch; do grep -R -l -F "$marker" build/client/assets; done; grep -R -l -F BATCH_FIELD_CHANGED build/server'
bash deploy/scripts/qa-r48a13c1.sh
echo '[PASS] 13C.2 QA tecnica in sola lettura.'

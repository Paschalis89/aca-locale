#!/usr/bin/env bash
# Read-only QA for storefront preview availability. No Shopify writes.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-12X.1: RUNNING WEB ASSETS ==='
test "$(docker inspect aca-locale-web --format '{{.State.Health.Status}}')" = healthy
docker exec aca-locale-web sh -ec '
  grep -R -l -F "aca-jx-resource-head-store" build/client/assets
  grep -R -l -F "aca-sc-preview-unavailable" build/client/assets
  grep -R -l -F "PRODUCT_NO_ONLINE_STORE_URL" build/server
'
bash deploy/scripts/qa-r48a12x.sh
echo '[PASS] 12X.1 QA read-only completed. Open the archived product and review its preview or the exact diagnostic reason.'

#!/usr/bin/env bash
# Read-only smoke QA; no translation, AI or Shopify publication requests.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13c3-thumbnail aca-13c3-snippets aca-13c3-context-card; do grep -R -l -F "$marker" build/client/assets; done; for marker in AcaContentContextNodes AcaContentContextTheme AcaContentContextImages; do grep -R -l -F "$marker" build/server; done'
bash deploy/scripts/qa-r48a13c2.sh
echo '[PASS] 13C.3 QA tecnica in sola lettura.'

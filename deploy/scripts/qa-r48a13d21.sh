#!/usr/bin/env bash
# Read-only smoke QA for the normal scanner and previous SEO analysis.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'grep -R -l -F aca-13d21-unified-scan build/client/assets'
bash deploy/scripts/qa-r48a13d2.sh
echo '[PASS] 13D.2.1 QA tecnica in sola lettura.'

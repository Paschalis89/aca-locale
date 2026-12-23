#!/usr/bin/env bash
# Read-only smoke QA
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'grep -R -l -F aca-13d23-selection build/client/assets'
bash deploy/scripts/qa-r48a13d22.sh
echo '[PASS] 13D.2.3 QA tecnica in sola lettura.'

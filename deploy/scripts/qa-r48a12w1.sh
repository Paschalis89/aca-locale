#!/usr/bin/env bash
# Read-only QA: actual running frontend release markers and existing DB stock/duplicate checks.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-12W.1: RUNNING WEB ASSETS ==='
test "$(docker inspect aca-locale-web --format '{{.State.Health.Status}}')" = healthy
docker exec aca-locale-web sh -ec '
  grep -R -l -F "aca-ts-developer-tools" build/client/assets
  grep -R -l -F "aca-ts-expanded-field" build/client/assets
  grep -R -l -F "AcaThemeStudioParentEvidence" build/server
'
echo '=== QA-12W.1: PROTECTED DATA AND THEME DRAFTS ==='
bash deploy/scripts/qa-r48a12w.sh
echo '[PASS] Read-only QA completed. Verify parent evidence by scanning the actual theme in the app.'

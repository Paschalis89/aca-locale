#!/usr/bin/env bash
# Read-only QA; no Shopify/provider calls.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/theme-automation.service.js; grep -q themeAutomationThemeId dist/translation-jobs/automation-policy.service.js'
docker exec aca-locale-web sh -ec 'grep -R -l -F "aca-a13-theme-automation" build/client/assets; grep -R -l -F "AcaThemeAutomationVerify" build/server'
bash deploy/scripts/qa-r48a13b.sh
echo '[PASS] 13C QA in sola lettura. Test funzionale separato in RELEASE_NOTES.'

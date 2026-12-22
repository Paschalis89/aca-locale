#!/usr/bin/env bash
# Read-only smoke QA. Never sync, enable scheduler or publish.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
echo '=== QA-13B: MERCATI E LINGUE ==='
docker exec aca-locale-web sh -ec '
  for marker in aca-m13b-studio aca-m13b-metrics aca-m13b-market-card aca-m13b-locale-filter; do
    grep -R -l -F "$marker" build/client/assets
  done
  grep -R -l -F "Sincronizza ACA" build/client/assets
  grep -R -l -F "I temi Shopify non sono inclusi nella pianificazione automatica" build/client/assets
'
bash deploy/scripts/qa-r48a13a.sh
echo '[PASS] 13B QA tecnica in sola lettura. Verificare Mercati, Lingue e Regole in Shopify Admin.'

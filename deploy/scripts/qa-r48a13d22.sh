#!/usr/bin/env bash
# Read-only smoke QA for scoped Metaobject admission and HTML repair.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-web sh -ec 'for marker in aca-13d22-html-repair aca-13d22-metaobject-job; do grep -R -l -F "$marker" build/client/assets; done'
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/metaobject-job-fields.js; test -s dist/translation-validation/shopify-rich-text.js; grep -q metaobjectJobFieldEligible dist/translation-jobs/translation-jobs.service.js; grep -q restoreRichTextProjection dist/translation-engine/translation-executor.service.js; grep -q RICH_TEXT_STRUCTURE_MISMATCH dist/translation-validation/translation-validator.service.js'
bash deploy/scripts/qa-r48a13d21.sh
echo '[PASS] 13D.2.2 QA tecnica in sola lettura.'

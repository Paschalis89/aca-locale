#!/usr/bin/env bash
# Read-only smoke QA; no provider call or Shopify mutation.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec aca-locale-backend sh -ec 'test -s dist/translation-jobs/theme-source-recovery.js; grep -q recoverMissingField dist/translation-jobs/theme-draft-translation.service.js'
docker exec aca-locale-web sh -ec 'grep -R -l -F "AcaThemeRecoverySource" build/server; grep -R -l -F "aca-recovery-list" build/client/assets; grep -R -l -F "scan-snapshot?kind=THEME" build/client/assets'
docker exec -i aca-locale-web node --input-type=module <<'JS'
import {PrismaClient} from '@prisma/client';
const db=new PrismaClient();
try{
 const count=await db.scanSnapshot.count();
 console.log('[PASS] Tabella SQLite ScanSnapshot disponibile; snapshot:',count);
}finally{await db.$disconnect()}
JS
bash deploy/scripts/qa-r48a13c52.sh
echo '[PASS] 13C.5.3 QA tecnica in sola lettura.'

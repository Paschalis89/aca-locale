import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const r=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('operations incidents are tenant-scoped bounded read only metadata and navigate to existing workspaces',()=>{
 const s=r('backend/src/operations/operations.service.ts'),ui=r('app/lib/operations-studio.tsx');
 assert.match(s,/translationJob.findMany\(\{where:\{shopId/);
 assert.match(s,/translationChangeEvent.findMany\(\{where:\{shopId/);
 assert.equal((s.match(/take:20/g)||[]).length,2);
 assert.doesNotMatch(s,/\.create\(|\.update\(|\.delete\(/);
 assert.match(ui,/openJob\(j.id\)/);assert.match(ui,/Disponibilità sconosciuta/);
});
test('reopening uses a manual new proposal and the ordinary validated approval and explicit publication flow',()=>{
 const ui=r('app/routes/app._index.tsx'),s=r('backend/src/translation-jobs/workspace-lifecycle.service.ts');
 assert.match(ui,/action:item.status==="REJECTED"\?"REOPEN_DISCARDED":"REVISE"/);assert.match(ui,/openStandardReview\(result.jobId,result.itemId\)/);
 assert.match(s,/status:'NEEDS_REVIEW',regeneratedFromItemId:item.id/);
 assert.match(s,/if \(item.status==='APPROVED'\)/);
 assert.match(s,/expectedTargetDigest/);
 assert.match(r('app/routes/api.shopify.translation-jobs.$jobId.items.$itemId.publish.ts'),/revisionTargetMatches/);
});

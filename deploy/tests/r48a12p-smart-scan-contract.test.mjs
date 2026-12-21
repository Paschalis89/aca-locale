import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const read=p=>readFileSync(p,'utf8');
test('12P availability stays read-only and shares the current-snapshot admission query',()=>{
  const service=read('backend/src/translation-jobs/translation-jobs.service.ts');
  const preview=service.slice(service.indexOf('async availability('),service.indexOf('async create('));
  assert.match(preview,/buildScanPlanner\(states, claims, available\)/);
  assert.match(preview,/filterUnclaimedSnapshots\(tx, shop.id, locale, texts, claims\)/);
  assert.match(preview,/RepeatableRead/);
  assert.doesNotMatch(preview,/\.(create|update|delete|enqueue)\(/);
  const manual=service.slice(service.indexOf('async create('),service.indexOf('async createFromShopifyChange('));
  const webhook=service.slice(service.indexOf('async createFromShopifyChange('),service.indexOf('private async findSnapshotClaims'));
  for(const path of [manual,webhook]){
    assert.ok(path.indexOf('await lockTranslationScope')<path.indexOf('await this.filterUnclaimedSnapshots'));
    assert.ok(path.indexOf('await this.filterUnclaimedSnapshots')<path.indexOf('tx.translationJob.create'));
    assert.match(path,/isolationLevel: 'ReadCommitted'/);
  }
  assert.match(service,/job: \{ shopId, targetLocale \}/);
  assert.match(service,/snapshotKey\(state.field.id, state.field.sourceDigest\)/);
});
test('12P guided batch consumes only freshly eligible fields and links exact claims',()=>{
  const ui=read('app/routes/app._index.tsx');
  assert.match(ui,/plannedJobSize\(availableForJob, batchMode, maxItems\)/);
  assert.match(ui,/maxItems: nextJobSize/);
  assert.match(ui,/availableForJob !== undefined && availableForJob > 0 && <ActionButton/);
  assert.match(ui,/openStandardReview\(claim.jobId,claim.id,claim.status\)/);
  assert.match(ui,/jobAvailability.refresh\(\);\s*scanAvailability.refresh\(\);/);
  assert.match(ui,/Dettagli scansione originale/);
  const panel=read('app/lib/scan-availability.tsx');
  assert.match(panel,/defaultGroup: Group = "resources"/);
  assert.match(panel,/group: defaultGroup/);
  assert.match(panel,/r.resources.map/);
  assert.match(panel,/openClaim\(claim\)/);
  assert.match(panel,/Nessun nuovo lavoro necessario/);
});

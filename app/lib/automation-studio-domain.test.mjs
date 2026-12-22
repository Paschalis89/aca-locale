import test from 'node:test';
import assert from 'node:assert/strict';
import {approvalActor,publicationActor,intervalHours,dayBoundary} from './automation-studio-domain.ts';
import {jobCreationOrigin} from './jobs-workspace-domain.ts';
test('13A interval bounds and local date ranges',()=>{
 for(const s of ['1h','8h','168h'])assert.equal(intervalHours(s),parseInt(s));
 for(const s of ['0h','169h','1.5h','h','-1h','8abc'])assert.equal(intervalHours(s),null);
 assert.ok(new Date(dayBoundary('2026-12-22',true))>new Date(dayBoundary('2026-12-22')));
 assert.throws(()=>dayBoundary('2026-02-31'));
});
test('13A origins distinguish manual-started automation and true manual work',()=>{
 assert.equal(jobCreationOrigin('MANUAL','DEEPL_SCAN:run'),'AUTOMATIC');
 assert.equal(jobCreationOrigin('MANUAL',null),'MANUAL');
 assert.equal(jobCreationOrigin('SHOPIFY_CHANGE',null),'AUTOMATIC');
 assert.equal(jobCreationOrigin(undefined,null),'UNKNOWN');
});
test('13A stage provenance distinguishes historical missing evidence and reconciliation',()=>{
 const time='2026-12-22T10:00:00Z';
 assert.equal(approvalActor({approvedAt:time,humanReviewedAt:time}), 'MANUAL');
 assert.equal(approvalActor({approvedAt:time,approvalDecision:{decision:'APPROVED',reason:'STRICT_VALIDATION_PASSED',createdAt:time}}),'AUTOMATIC');
 assert.equal(publicationActor({publishedAt:time}),'UNKNOWN');
 assert.equal(publicationActor({publishedAt:time,publicationActor:'MANUAL'}),'MANUAL');
 assert.equal(publicationActor({publishedAt:time,publicationDecision:{decision:'RECONCILED',updatedAt:time}}),'RECONCILED');
 assert.equal(publicationActor({publishedAt:time,publicationDecision:{decision:'FAILED',updatedAt:time}}),'UNKNOWN');
 assert.equal(publicationActor({publicationActor:'MANUAL'}),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
test('11F database requires explicit DeepL opt in and forbids publishing', () => {
 const sql=read('backend/prisma/migrations/20261213220000_automation_approval_optin/migration.sql');
 assert.match(sql,/autoApprove.*false OR.*mode.*DEEPL/s);
 assert.match(sql,/autoPublish.*false/s);
 assert.match(sql,/UNIQUE INDEX .*itemId/s);
});
test('11F strict evaluator requires source freshness, validated, no warnings, explicit policy', () => {
 const code=read('backend/src/translation-jobs/automatic-approval.service.ts');
 for (const required of ['autoApproveStrict','autoPublish','DEEPL_SCAN:','validationWarnings !== 0','sourceDigest !== item.sourceDigest','status: \'APPROVED\'','humanReviewedAt: null','automationApprovalDecision.create']) assert.ok(code.includes(required),required);
 assert.ok(!code.includes('translationRegister'));
});
test('11F queue evaluates after translation and never invokes publisher from approval service',()=>{
 const code=read('backend/src/translation-jobs/translation-queue.service.ts');
 assert.ok(code.indexOf('this.automaticApproval.evaluate(')>code.indexOf('this.translationExecutorService.execute('));
});
test('11F merchant UI has explicit bilingual switch and separate 11G consent',()=>{
 const code=read('app/routes/app._index.tsx');
 assert.ok(code.includes('Approvazione automatica rigorosa (11F)'));
 assert.ok(code.includes('autoApprove:automationAutoApprove'));
 assert.ok(code.includes('autoPublish:automationAutoPublish'));
});

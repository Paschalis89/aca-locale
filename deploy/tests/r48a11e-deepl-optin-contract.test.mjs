import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('DeepL remains opt-in and auto publishing stays disabled',()=>{
 const s=read('backend/src/translation-jobs/automation-policy.service.ts');
 assert.match(s, /current\?\.mode === 'DEEPL' && current.enabled/);
 assert.match(s,/autoApprove: false, autoApproveStrict: true, autoPublish: false/);
 assert.match(s,/maxAttemptsOverride|enqueue\(job.id,domain,undefined,1\)/);
});
test('DeepL jobs reuse the guarded job system with idempotent key and manual-only origin',()=>{
 const s=read('backend/src/translation-jobs/translation-jobs.service.ts');
 assert.match(s, /automationKey: internalAutomation.key/);
 assert.match(s, /origin: 'MANUAL'/);
 assert.match(s, /internalAutomation \? 'DEEPL'/);
 assert.match(s, /lockTranslationScope/);
 assert.match(s, /filterUnclaimedSnapshots/);
});
test('migration has positive bounded limits and forbids automatic publishing',()=>{
 const s=read('backend/prisma/migrations/20261213180000_automation_deepl_optin/migration.sql');
 assert.match(s, /"mode" IN \('DETECT','DEEPL'\)/);
 assert.match(s, /"autoApprove" = false AND "autoPublish" = false/);
 assert.match(s, /AutomationPolicy_deepl_daily_limit/);
});
test('full auto remains disabled; DeepL settings are visible in merchant UI',()=>{
 const s=read('app/routes/app._index.tsx');
 assert.match(s, /deeplDailyLimit/);
 assert.match(s, /deeplRunLimit/);
 assert.match(s, /automationMode === 'FULL'/);
 assert.match(read("app/lib/automation-studio.tsx"), /deepLResult|deeplResult/);
});

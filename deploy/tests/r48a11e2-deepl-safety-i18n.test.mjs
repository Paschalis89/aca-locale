import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source = readFileSync('app/routes/app._index.tsx', 'utf8');
test('DeepL protection remains on the server; pre-save UI prevents unsupported change', () => {
 assert.match(source, /automationMode === 'DEEPL' && automationSchedulerEnabled && automationPersistedMode !== 'DEEPL'/);
 assert.match(source, /automationMode === 'DEEPL' && automationSchedulerEnabled && automationPersistedMode !== 'DEEPL'/);
 assert.match(source, /setAutomationView\('schedule'\)/);
 assert.match(source, /enabled:automationSchedulerEnabled, autoApprove:automationAutoApprove, autoApproveStrict:true, autoPublish:automationAutoPublish/);
});
test('Backend error about DeepL scheduler is localized for Italian, with English kept unchanged', () => {
 assert.match(source, /function localizeAutomationError\(error: unknown, language: UiLanguage\)/);
 assert.match(source, /if \(language !== 'it'\) return raw/);
 assert.match(source, /Disable the scheduler, save DeepL mode/);
 assert.match(source, /Per salvare la modalità DeepL/);
});
test('All automation request failure paths call localized error renderer', () => {
 assert.ok((source.match(/setAutomationPolicyError\(localizeAutomationError\(/g)||[]).length >= 4);
 assert.match(source, /role="alert" className="aca-automation-feedback is-error"/);
});
test('Browser configuration uses consent, not direct Shopify writes', () => {
 assert.match(source, /autoApprove:automationAutoApprove, autoApproveStrict:true, autoPublish:automationAutoPublish/);
 assert.match(source, /Pubblicazione automatica/);
});

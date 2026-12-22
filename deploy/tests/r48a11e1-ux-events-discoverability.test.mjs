import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source = readFileSync('app/routes/app._index.tsx','utf8');
test('new automation hero, stepper, tab routing and mobile layout',()=>{
 for(const token of ['aca-automation-new-hero','aca-automation-stepper','aca-automation-pill','aca-automation-v2 .aca-automation-panel','@media(max-width:800px)']) assert.ok(source.includes(token),token);
 for(const tab of ['overview','rules','schedule','events']) assert.ok(source.includes(`automationView === '${tab}'`));
});
test('feedback only set after persisted successful save / run API',()=>{
 const start=source.indexOf('const saveAutomationPolicy = async');
 const end=source.indexOf('const runShopifyAutomation = async');
 const save=source.slice(start,end);
 assert.ok(save.indexOf("apiCall('/api/backend/automation-policy'")>=0);
 assert.ok(save.indexOf("setAutomationFeedback('saved')")>save.indexOf("await apiCall('/api/backend/automation-policy'"));
 const run=source.slice(end,source.indexOf('const simulateAutomation = async'));
 assert.ok(run.indexOf("setAutomationFeedback('queued')")>run.indexOf("await apiCall('/api/backend/automation-run'"));
 assert.ok(run.includes('setAutomationQueuedRunId'));
});
test('event history is backend-sourced and exposes DeepL job links without synthetic runs',()=>{
 const studio=readFileSync('app/lib/automation-studio.tsx','utf8');
 assert.match(studio,/api\/backend\/automation-runs\?/);
 assert.match(studio,/r\.deeplJobId\?/);
 assert.match(studio,/openJob\(r\.deeplJobId!\)/);
 assert.match(studio,/data\.items\.flatMap/);
 assert.match(source,/<AutomationHistory /);
 assert.match(source,/setAutomationView\('events'\)/);
});
test('existing paid and approval safety controls remain',()=>{
 assert.match(source,/autoApprove:automationAutoApprove, autoApproveStrict:true, autoPublish:automationAutoPublish/);
 assert.match(source,/automationMode === 'FULL'/);
 assert.match(source,/automationSchedulerEnabled/);
 assert.match(source,/Deepl|DeepL/);
 assert.match(source,/da sola non pubblica mai su Shopify/);
});

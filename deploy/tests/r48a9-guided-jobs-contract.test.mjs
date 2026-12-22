import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const src = readFileSync('app/routes/app._index.tsx','utf8');
const start=src.indexOf('{activeTab === "jobs" ? (');
const end=src.indexOf('{activeTab === "review" ? (',start);
assert.ok(start !== -1 && end > start);
const jobs=src.slice(start,end);
test('jobs page has four phase navigation without automatic Shopify mutation',()=>{
 assert.match(jobs,/aca-guided-jobs-stepper/); assert.match(jobs,/aca-guided-jobs-stage-active/);
 assert.match(jobs,/setActiveTab\(step.id\)/); assert.doesNotMatch(jobs,/translationsRegister\(/);
});
test('KPI are computed from real loaded jobs and drafts, never mock values',()=>{
 assert.match(src,/const activeJobCount = jobs.filter/);
 assert.match(src,/const jobsCompletedCount = jobs.filter/);
 assert.match(src,/const jobsAwaitingReview = themeDrafts.reduce/);
 assert.match(jobs,/jobsAwaitingReview/);assert.match(jobs,/themeDrafts.length/);
});
test('filters and pagination preserve one unified jobs and themes feed',()=>{
 assert.match(src,/const visibleUnifiedJobs = unifiedJobs.slice/);
 assert.match(jobs,/visibleUnifiedJobs.map\(entry => entry.kind === "STANDARD"/);
 assert.match(jobs,/setJobOriginFilter\(value\)/);
 assert.match(jobs,/setJobsPage\(1\)/);
 assert.match(jobs,/jobsTotalPages/);
});
test('standard jobs retain selection and detail API',()=>{
 assert.match(jobs,/loadJobDetail\(entry.job.id\)/);
 assert.match(jobs,/setSelectedJobId\(entry.job.id\)/);
 assert.match(jobs,/selectedJob.items \?\? \[\]/);
});
test('theme drafts show their own detail in right pane with next action',()=>{
 assert.match(src,/const selectedThemeJob = useMemo/);
 assert.match(jobs,/selectedThemeJob \?/);
 assert.match(jobs,/aca-guided-next-action/);
 assert.match(jobs,/selectedThemeJob.selectedFields.filter\(field=>themeJobFocus\?\.draftId!==selectedThemeJob.id\|\|themeJobFocus.key===field.key\).map/);
 assert.match(jobs,/setSelectedThemeDraftId\(isSelected \? null : draft.id\)/);
});
test('automation monitor moved from Jobs to the dedicated System workspace',()=>{
 assert.doesNotMatch(jobs,/<details className="aca-guided-jobs-automation">/);
 assert.match(src,/activeTab === "automations"/);
 assert.match(src,/loadAutomationMonitor\(\)/);
 assert.match(src,/automationMonitor\?\.events\.total/);
});
test('dangerous actions remain on explicit existing buttons',()=>{
 assert.match(jobs,/translateThemeDraftNext\(draft.id\)/);
 assert.match(jobs,/onClick=\{createJob\}/);
 assert.match(jobs,/onClick=\{cancelJob\}/);
 assert.doesNotMatch(jobs,/autoPublish|publishApprovedThemeField\(/);
});
test('responsive jobs page styles are scoped',()=>{
 assert.match(src,/\.aca-guided-jobs-stepper/);
 assert.match(src,/\.aca-guided-jobs-kpis/);
 assert.match(src,/@media \(max-width: 760px\) \{ \.aca-guided-jobs-kpis/);
});

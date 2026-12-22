import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const src=readFileSync('app/routes/app._index.tsx','utf8');
const css=readFileSync('app/lib/jobs-workspace.css','utf8');
const start=src.indexOf('{activeTab === "jobs" ? (');
const end=src.indexOf('{activeTab === "review" ? (',start);
assert.ok(start!==-1&&end>start);
const jobs=src.slice(start,end);

test('jobs page has contextual navigation without automatic Shopify mutation',()=>{
  for(const tab of ['current','active','done','archive','all']) assert.match(src,new RegExp('contextAction\\("'+tab+'"'));
  assert.match(jobs,/aca-jx-list/);assert.match(jobs,/aca-jx-detail/);
  assert.doesNotMatch(jobs,/translationsRegister\(/);
});
test('KPI are computed from real loaded current jobs and drafts, never mock values',()=>{
  assert.match(src,/const currentJobs=allUnifiedJobs.filter/);
  assert.match(src,/currentJobs.every\(e=>e.summary.verified\)/);
  assert.match(jobs,/jobsMetricsReady\?metric.value:"—"/);
  assert.match(jobs,/changeJobContext\(metric.filter,"CURRENT"\)/);
});
test('filters and pagination preserve one unified jobs and themes feed',()=>{
  assert.match(src,/const visibleUnifiedJobs = unifiedJobs.slice/);
  assert.match(jobs,/visibleUnifiedJobs.map\(entry=><article/);
  assert.match(jobs,/setJobOriginFilter\(e.target.value\)/);
  assert.match(jobs,/setJobsPage\(1\)/);
  assert.match(jobs,/jobsTotalPages/);
  const back=src.slice(src.indexOf('const goJobList='),src.indexOf('const changeJobContext='));
  assert.doesNotMatch(back,/setJobsPage|setJobStatusFilter|setJobOriginFilter/);
});
test('standard jobs retain exact selection and detail API',()=>{
  assert.match(jobs,/loadJobDetail\(entry.job.id\)/);
  assert.match(src,/setSelectedJobId\(jobId\)/);
  assert.match(src,/data.id!==jobId\|\|!Array.isArray\(data.items\)/);
  assert.match(src,/request!==jobDetailRequest.current\|\|selectedJobIdRef.current!==jobId/);
  assert.match(jobs,/groupJobFields\(standardItems\)/);
});
test('theme drafts now have a full-width dedicated detail with next action and exact focus',()=>{
  assert.match(src,/const selectedThemeJob = useMemo/);
  assert.match(jobs,/jobDetailVisible \? <section className="aca-jx-detail"/);
  assert.match(jobs,/draft.selectedFields.filter\(field=>themeJobFocus\?\.draftId!==draft.id\|\|themeJobFocus.key===field.key\)/);
  assert.match(jobs,/setSelectedThemeDraftId\(entry.id\)/);
  assert.match(jobs,/translateThemeDraftNext\(draft.id\)/);
});
test('automation monitor remains in the dedicated System workspace',()=>{
  assert.doesNotMatch(jobs,/<details className="aca-guided-jobs-automation">/);
  assert.match(src,/activeTab === "automations"/);
  assert.match(src,/loadAutomationMonitor\(\)/);
  assert.match(src,/automationMonitor\?\.events.total/);
});
test('dangerous actions remain on explicit existing buttons',()=>{
  assert.match(jobs,/translateThemeDraftNext\(draft.id\)/);
  assert.match(jobs,/onClick=\{createJob\}/);
  assert.match(jobs,/onClick=\{cancelJob\}/);
  assert.doesNotMatch(jobs,/autoPublish|publishApprovedThemeField\(/);
});
test('responsive jobs page styles are scoped and list has no nested scroll or paired pane',()=>{
  assert.match(css,/\.aca-jx-list/);
  assert.match(css,/\.aca-jx-kpis/);
  assert.match(css,/@media\(max-width:720px\)/);
  assert.doesNotMatch(css,/overflow-y\s*:\s*auto/);
  assert.doesNotMatch(jobs,/aca-layout-jobs/);
});

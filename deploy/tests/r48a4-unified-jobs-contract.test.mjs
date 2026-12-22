import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = readFileSync('app/routes/app._index.tsx','utf8');
const start=source.indexOf('{activeTab === "jobs" ? (');
const end=source.indexOf('{activeTab === "review" ? (',start);
assert.ok(start!==-1&&end>start);
const jobs=source.slice(start,end);

test('Theme drafts and standard jobs share one displayed work list',()=>{
  assert.match(jobs,/Tutti i lavori di traduzione/);
  assert.match(jobs,/visibleUnifiedJobs.map\(entry=><article/);
  assert.match(source,/const visibleUnifiedJobs = unifiedJobs.slice/);
  assert.match(jobs,/aca-jx-row/);
  assert.match(jobs,/entry.kind==="STANDARD"/);
  assert.doesNotMatch(jobs,/aca-layout-jobs|aca-unified-theme-job/);
});
test('Aggregation is read-only and sorted by creation date without changing persisted jobs',()=>{
  assert.match(source,/const allUnifiedJobs=useMemo\(\(\)=>\[/);
  assert.match(source,/\.sort\(\(a,b\)=>b.createdAt.localeCompare\(a.createdAt\)\)/);
  assert.match(source,/jobOriginFilter===entry.kind/);
  assert.doesNotMatch(jobs,/UPDATE "ThemeTranslationDraft"|DELETE FROM|prisma\./);
});
test('One filter surface supports kind, locale, origin, statuses and search for theme drafts',()=>{
  for(const field of ['jobOriginFilter','jobStatusFilter','jobSearch','jobLocaleFilter','jobCreationOriginFilter'])assert.match(jobs,new RegExp(field));
  assert.match(source,/draft.resourceGid,draft.themeId,draft.targetLocale/);
  assert.match(source,/entry.title,\.\.\.entry.search/);
});
test('Standard job details and manual/automatic origin remain',()=>{
  assert.match(source,/jobCreationOrigin\(job.origin,job.automationKey\)/);
  assert.match(jobs,/loadJobDetail\(entry.job.id\)/);
  assert.match(source,/setSelectedJobId\(jobId\)/);
  assert.match(jobs,/aca-jx-detail/);
  assert.match(jobs,/Origine/);
});
test('Theme drafts keep DeepL next-field and review and technical detail',()=>{
  assert.match(jobs,/translateThemeDraftNext\(draft.id\)/);
  assert.match(jobs,/jobReviewActions\(selectedWork.kind,selectedWork.id/);
  assert.match(source,/openThemeReview\(id,status\)/);
  assert.match(jobs,/draft.resourceGid/);
  assert.match(jobs,/draft.themeId/);
  assert.match(jobs,/field.itemStatus\?\?"PENDING"/);
  assert.doesNotMatch(jobs,/reviewThemeDraftField\(|publishApprovedThemeField\(/);
});
test('Creating a standard job is collapsed by default and theme drafts start in Scanner',()=>{
  assert.match(source,/const \[showCreateJob, setShowCreateJob\] = useState\(false\)/);
  assert.match(jobs,/showCreateJob \? \(/);
  assert.match(jobs,/chooseJobType \? <Card/);
  assert.match(jobs,/setChooseJobType\(false\);setScannerMode\("THEME"\);setActiveTab\("scanner"\)/);
});
test('Both sources can be refreshed without mutating Shopify or the backend',()=>{
  assert.match(jobs,/void loadJobs\(true\); void loadThemeDrafts\(\);/);
  assert.match(source,/apiCall\("\/api\/shopify\/theme-drafts", \{\}, false\)/);
  assert.doesNotMatch(jobs,/publishThemeDraft|publication\/confirm|translationRegister/);
});

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync('app/routes/app._index.tsx', 'utf8');
const start = source.indexOf('{activeTab === "jobs" ? (');
const end = source.indexOf('{activeTab === "review" ? (', start);
assert.ok(start !== -1 && end > start);
const jobs = source.slice(start, end);

test('Theme drafts and standard jobs share one displayed work list', () => {
  assert.match(jobs, /Tutti i lavori di traduzione/);
  assert.match(jobs, /visibleUnifiedJobs\.map\(entry => entry\.kind === "STANDARD"/);
  assert.match(source, /const visibleUnifiedJobs = unifiedJobs\.slice/);
  assert.match(jobs, /aca-guided-job-row/);
  assert.match(jobs, /aca-unified-theme-job/);
  assert.doesNotMatch(jobs, /<Card title=\{language === "it" \? "Lavori temi Shopify"/);
});
test('Aggregation is read-only and sorted by creation date without changing persisted jobs', () => {
  assert.match(source, /const unifiedJobs = useMemo\(\(\) =>/);
  assert.match(source, /\[\.\.\.standard, \.\.\.themes\]\.sort\(\(a, b\) => b\.createdAt\.localeCompare\(a\.createdAt\)\)/);
  assert.match(source, /jobOriginFilter === "THEME"/);
  assert.match(source, /jobOriginFilter === "STANDARD"/);
  assert.doesNotMatch(jobs, /UPDATE "ThemeTranslationDraft"|DELETE FROM|prisma\./);
});
test('One filter surface supports source, statuses, and search for theme drafts', () => {
  assert.match(jobs, /jobOriginFilter/);
  assert.match(jobs, /jobStatusFilter/);
  assert.match(jobs, /jobSearch/);
  assert.match(source, /draft\.resourceGid, draft\.themeId, draft\.targetLocale/);
  assert.match(source, /filteredThemeDrafts/);
});
test('Standard job details and manual/automatic origin remain', () => {
  assert.match(jobs, /Job standard · Automatico Shopify/);
  assert.match(jobs, /Job standard · Manuale/);
  assert.match(jobs, /loadJobDetail\(entry\.job\.id\)/);
  assert.match(jobs, /setSelectedJobId\(entry\.job\.id\)/);
  assert.match(jobs, /Job Detail/);
});
test('Theme drafts keep DeepL next-field and review and technical detail', () => {
  assert.match(jobs, /translateThemeDraftNext\(draft\.id\)/);
  assert.match(jobs, /jobReviewActions\("THEME",draft\.id,themeCounts\(draft\)\)/);
  assert.match(source, /openThemeReview\(id,status\)/);
  assert.match(jobs, /draft\.resourceGid/);
  assert.match(jobs, /draft\.themeId/);
  assert.match(jobs, /item\.itemStatus \?\? "PENDING"/);
  assert.doesNotMatch(jobs, /reviewThemeDraftField\(|item\.translatedValue|item\.sourceValue/);
});
test('Creating a standard job is collapsed by default and theme drafts start in Scanner', () => {
  assert.match(source, /const \[showCreateJob, setShowCreateJob\] = useState\(false\)/);
  assert.match(jobs, /\{showCreateJob \? <Card title=\{uiTranslate\("Create Job"/);
  assert.match(jobs, /setShowCreateJob\(current => !current\)/);
  assert.match(jobs, /setActiveTab\("scanner"\)/);
});
test('Both sources can be refreshed without mutating Shopify or the backend', () => {
  assert.match(jobs, /void loadJobs\(true\); void loadThemeDrafts\(\);/);
  assert.match(source, /apiCall\("\/api\/shopify\/theme-drafts", \{\}, false\)/);
  assert.doesNotMatch(jobs, /publishThemeDraft|publication\/confirm|translationRegister/);
});

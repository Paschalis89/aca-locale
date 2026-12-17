import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync('app/routes/app._index.tsx','utf8');
const backend=readFileSync('backend/src/translation-jobs/translation-jobs.service.ts','utf8');
const review=ui.slice(ui.indexOf('{activeTab === "review" ? (\n          <div className="aca-layout-review aca-review-studio">'),ui.indexOf('{activeTab === "markets" ? ('));
const actions=ui.slice(ui.indexOf('const approveReview ='),ui.indexOf('const loadThemeResourcePreview'));
const preview=ui.slice(ui.indexOf('function ReviewPreview('),ui.indexOf('function ReadOnlyBlock('));
test('review workspace uses independent exact queue selection and ignores obsolete search responses',()=>{
  assert.match(ui,/reviewPageKey === reviewRequestKey/);
  assert.match(ui,/standardReviewEntries\.find\(\(\{item\}\) => standardKey\(item\.id\) === reviewSelection\)/);
  assert.match(ui,/themeReviewEntries\.find\(/);
  assert.doesNotMatch(review,/setSelectedJobId|loadJobDetail|selectedItemId/);
  assert.match(ui,/if \(!cancelled\) \{\s*if \(reviewPageNumber > data\.pages\)/);
});
test('counts and priority are scoped to authenticated shop and DB filters',()=>{
  assert.match(backend,/groupBy\(\{\s*by: \['status'\], where: \{ \.\.\.scopedWhere/);
  assert.match(backend,/job: \{ shopId: shop\.id/);
  assert.match(backend,/query\.sort === 'priority'/);
  assert.match(backend,/fields: \{ where: \{ key: 'title', deletedAt: null/);
  assert.match(review,/ultime 100 bozze/);
});
test('preview never injects HTML, attributes or remote images; explicit code mode remains',()=>{
  assert.match(preview,/parseReviewPreview\(value\)/);
  assert.match(preview,/node\.tag==="a"\?"span"/);
  assert.match(preview,/node\.tag==="img"/);
  assert.match(preview,/<pre>\{value\|\|"—"\}<\/pre>/);
  assert.doesNotMatch(preview,/dangerouslySetInnerHTML|DOMParser|<iframe|<img|href=|innerHTML/);
});
test('approval and continue uses existing manual approval only and refreshes after success',()=>{
  const approve=actions.slice(0,actions.indexOf('const rejectItem'));
  assert.match(approve,/\/items\/\$\{item\.id\}\/approve/);
  assert.match(approve,/approvedValue:editor\.value/);
  assert.match(approve,/if \(advance\) setReviewSelection\(next/);
  assert.doesNotMatch(approve,/\/publish|publishApprovedThemeField/);
  assert.match(review,/Approva e continua/);
});
test('publication remains approved-only and explicitly confirmed inside ACA',()=>{
  assert.match(actions,/reviewItem\?\.status !== "APPROVED"/);
  assert.match(actions,/if \(!resourceId\)/);
  assert.match(actions,/setReviewConfirmation\(\{\s*title: language === "it" \? "Pubblica su Shopify"/);
  assert.match(actions,/confirm: \(\) => runReviewAction\("publish-item"/);
  assert.match(actions,/\/verify/);
  assert.doesNotMatch(actions,/window\.confirm|window\.alert/);
  assert.match(preview,/showModal\(\)/);
  assert.match(preview,/submitted\.current/);
});
test('AI suggestion is not saved until approval and history reports facts from the audit',()=>{
  assert.match(review,/correction\.state === "VALIDATED"/);
  assert.match(review,/setReviewEditor\(\{\.\.\.editor,value:reviewItem\.aiReviewSuggestedTranslation/);
  assert.match(review,/reviewItem\.humanReviewedAt/);
  assert.match(review,/reviewItem\.approvalDecision\?\.decision/);
  assert.match(review,/reviewItem\.publicationDecision\?\.decision/);
  assert.match(review,/disabled=\{Boolean\(busyAction\)\|\|editorDirty\}/);
});

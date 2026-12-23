type Issue = { code: string; severity: string; message: string };
type Row = {
  id: string; sourceMatch: string; sourceTerm: string; sourceRole: string;
  targetRole: string; targetForm: string | null; verdict: string;
  explanation: string; excerpt: string; mode: string; category: string; feature: string; allowedForms: string[];
};
export type ContextReview = {
  version: 'ACA_CONTEXT_REVIEW_V1';
  issues: Issue[];
  historical?: boolean;
  requiresHumanReview: boolean;
  context: { totalOccurrences: number; complete: boolean; rows: Row[] };
  correction: { state: 'NONE' | 'VALIDATED' | 'BLOCKED'; score: number | null; issues: Issue[] };
};
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const issueList = (v: unknown): Issue[] => Array.isArray(v) ? v.filter((i): i is Issue => record(i) && typeof i.code === 'string' && typeof i.severity === 'string' && typeof i.message === 'string') : [];
// Historical reviews were plain arrays. No migration or backfill is required.
export function readContextReview(value: unknown): ContextReview | null {
  if (!record(value) || value.version !== 'ACA_CONTEXT_REVIEW_V1' || !record(value.context) || !record(value.correction)) return null;
  const { context, correction } = value;
  if (!Array.isArray(context.rows) || typeof context.totalOccurrences !== 'number' || typeof context.complete !== 'boolean' ||
      typeof value.requiresHumanReview !== 'boolean' || !['NONE','VALIDATED','BLOCKED'].includes(String(correction.state))) return null;
  const rows = context.rows.filter((r): r is Row => record(r) &&
    ['id','sourceMatch','sourceTerm','sourceRole','targetRole','verdict','explanation','excerpt','mode','category','feature'].every(k => typeof r[k] === 'string') &&
    (r.targetForm === null || typeof r.targetForm === 'string') &&
    Array.isArray(r.allowedForms) && r.allowedForms.every(v => typeof v === 'string'));
  if (rows.length !== context.rows.length) return null;
  return { version: 'ACA_CONTEXT_REVIEW_V1', historical:value.historical===true, requiresHumanReview: value.requiresHumanReview,
    issues: issueList(value.issues),
    context: { totalOccurrences: context.totalOccurrences, complete: context.complete, rows },
    correction: { state: correction.state as ContextReview['correction']['state'],
      score: correction.state === 'VALIDATED' && typeof correction.score === 'number' && Number.isInteger(correction.score) && correction.score >= 0 && correction.score <= 100 ? correction.score : null,
      issues: issueList(correction.issues) } };
}
export function legacyReviewIssues(value: unknown) { return issueList(value); }
export function contextualReviewSummary(value: unknown) {
  const report = readContextReview(value);
  if (!report) return null;
  return { total: report.context.totalOccurrences, analyzed: report.context.rows.length,
    compliant: report.context.rows.filter(r => r.verdict === 'COMPLIANT').length,
    needsReview: report.requiresHumanReview || !report.context.complete };
}

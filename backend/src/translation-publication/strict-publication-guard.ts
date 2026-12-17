// 11G policy and snapshot predicates. No Shopify or database side effects.
export type PublicationPolicy = {
  enabled: boolean; mode: string; scope: string; resourceTypes: unknown;
  autoApprove: boolean; autoApproveStrict: boolean; autoPublish: boolean;
  approvalEnabledAt: Date | null; publicationEnabledAt: Date | null; targetLocale: string;
};
type Merchant = { requireHumanReview: boolean; autoTranslate: boolean; autoPublish: boolean; enableAiReview: boolean };
export type PublicationJob = {
  id: string; shopId: string; origin: string; automationKey: string | null; provider: string | null;
  status: string; createdAt: Date; sourceLocale: string; targetLocale: string;
  shop: { status: string; sourceLocale: string | null; settings: Merchant | null; automationPolicy: PublicationPolicy | null };
};
export type PublicationItem = {
  id: string; jobId: string; provider: string | null; status: string; sourceDigest: string; sourceValue: string;
  translatedValue: string | null; approvedValue: string | null; approvedAt: Date | null;
  humanReviewedAt: Date | null; publishedAt: Date | null;
  validationPassed: boolean | null; validationErrors: number; validationWarnings: number;
  aiReviewedAt: Date | null; aiReviewPassed: boolean | null; aiReviewScore: number | null;
  approvalDecision: { shopId: string; jobId: string; itemId: string; decision: string; reason: string; sourceDigest: string; createdAt: Date } | null;
  field: { key: string; type: string; sourceLocale: string; sourceDigest: string; sourceValue: string; deletedAt: Date | null;
    resource: { shopId: string; resourceType: string; deletedAt: Date | null };
    states: { targetLocale: string; status: string }[] };
  job: PublicationJob;
};
export function strictJobBlock(job: PublicationJob): string | null {
  const p = job.shop.automationPolicy;
  const s = job.shop.settings;
  if (job.origin !== 'MANUAL' || !job.automationKey?.startsWith('DEEPL_SCAN:') || job.provider !== 'DEEPL' ||
      !['COMPLETED', 'PARTIAL'].includes(job.status)) return 'NOT_DEEPL_AUTOMATION_JOB';
  if (job.shop.status !== 'ACTIVE' || !s || s.requireHumanReview || s.autoTranslate || s.autoPublish)
    return 'MERCHANT_GUARD';
  if (!p?.enabled || p.mode !== 'DEEPL' || !p.autoApprove || !p.autoApproveStrict || !p.autoPublish ||
      p.scope !== 'SELECTED' || !p.approvalEnabledAt || !p.publicationEnabledAt ||
      p.publicationEnabledAt < p.approvalEnabledAt) return 'PUBLICATION_NOT_OPTED_IN';
  if (job.createdAt < p.publicationEnabledAt || job.createdAt < p.approvalEnabledAt) return 'JOB_PREDATES_OPT_IN';
  if (job.targetLocale !== 'en' || job.targetLocale !== p.targetLocale ||
      job.sourceLocale !== job.shop.sourceLocale || job.sourceLocale === job.targetLocale) return 'LOCALE_MISMATCH';
  return null;
}
export function strictItemBlock(item: PublicationItem): string | null {
  const j = item.job; const p = j.shop.automationPolicy; const f = item.field; const a = item.approvalDecision;
  const jobBlock = strictJobBlock(j);
  if (jobBlock) return jobBlock;
  if (item.status !== 'APPROVED' || item.provider !== 'DEEPL' || !item.approvedAt || item.humanReviewedAt ||
      item.publishedAt || !a || a.decision !== 'APPROVED' || a.reason !== 'STRICT_VALIDATION_PASSED' ||
      a.itemId !== item.id || a.jobId !== j.id || a.shopId !== j.shopId || a.sourceDigest !== item.sourceDigest ||
      a.createdAt < p!.publicationEnabledAt! || item.approvedAt < p!.publicationEnabledAt!) return 'NOT_STRICTLY_APPROVED';
  if (f.resource.shopId !== j.shopId || !Array.isArray(p!.resourceTypes) || !p!.resourceTypes.includes(f.resource.resourceType) ||
      !['PRODUCT','COLLECTION','PAGE','BLOG','ARTICLE'].includes(f.resource.resourceType) ||
      f.type.toUpperCase() === 'URI' || /(^|[._-])(handle|url|email|phone|sku|barcode|price)([._-]|$)/i.test(f.key)) return 'RESTRICTED_FIELD';
  if (f.deletedAt || f.resource.deletedAt || f.sourceLocale !== j.sourceLocale ||
      f.sourceDigest !== item.sourceDigest || f.sourceValue !== item.sourceValue) return 'SOURCE_CHANGED';
  if (item.validationPassed !== true || item.validationErrors !== 0 || item.validationWarnings !== 0)
    return 'QUALITY_GUARD_FAILED';
  if (!item.approvedValue?.trim() || item.approvedValue !== item.translatedValue ||
      item.approvedValue.trim() === item.sourceValue.trim()) return 'APPROVED_VALUE_CHANGED';
  if ((j.shop.settings!.enableAiReview || item.aiReviewedAt) &&
      (!item.aiReviewedAt || item.aiReviewPassed !== true || (item.aiReviewScore ?? 0) < 90))
    return 'AI_REVIEW_NOT_PASSED';
  // In 11G only missing translations are written automatically. OUTDATED
  // translations (including external edits) require a person.
  if (!f.states.some(s => s.targetLocale === j.targetLocale && s.status === 'MISSING'))
    return 'TARGET_NOT_MISSING';
  return null;
}

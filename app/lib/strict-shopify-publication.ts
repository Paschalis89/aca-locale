// 11G: explicit no-overwrite check and exact mutation acknowledgement.
// Kept framework-independent for deterministic tests; only the internal route
// supplies the authenticated Shopify admin client.
export type PublicationPayload = {
  resourceId: string; resourceType: string; key: string; sourceLocale: string;
  targetLocale: string; sourceDigest: string; value: string;
};
type Outcome = 'PUBLISHED' | 'RECONCILED' | 'SKIPPED' | 'FAILED' | 'READ_FAILED' | 'UNCERTAIN';
type Result = { outcome: Outcome; reason: string };
type Authorization = { allowed: true; payload: PublicationPayload } | { allowed: false; reason: string };
type ShopifyField = { key: string; locale: string; value: string; digest: string };
type ShopifyTranslation = { key: string; locale: string; value: string; outdated: boolean; market?: { id: string } | null };
type ReadResult = { errors?: unknown; data?: { translatableResource?: { resourceId: string; translatableContent: ShopifyField[]; translations: ShopifyTranslation[] } | null } };
type WriteResult = { errors?: unknown; data?: { translationsRegister?: { translations?: ShopifyTranslation[]; userErrors?: unknown[] } } };
const result = (outcome: Outcome, reason: string): Result => ({ outcome, reason });
const exact = (t: ShopifyTranslation, p: PublicationPayload) =>
  t.key === p.key && t.locale === p.targetLocale && t.value === p.value && t.outdated === false && t.market === null;
const valid = (p: PublicationPayload) => p && /^gid:\/\/shopify\//.test(p.resourceId) &&
  ['PRODUCT','COLLECTION','PAGE','BLOG','ARTICLE'].includes(p.resourceType) &&
  typeof p.key === 'string' && !!p.key && !/(^|[._-])(handle|url|email|phone|sku|barcode|price)([._-]|$)/i.test(p.key) &&
  p.targetLocale === 'en' && !!p.sourceLocale && p.sourceLocale !== p.targetLocale &&
  typeof p.sourceDigest === 'string' && !!p.sourceDigest && typeof p.value === 'string' && !!p.value.trim();

export async function publishMissingTranslation(options: {
  authorize: (forWrite: boolean) => Promise<Authorization>;
  read: (p: PublicationPayload) => Promise<unknown>;
  register: (p: PublicationPayload) => Promise<unknown>;
  reconcileOnly: boolean;
}): Promise<Result> {
  let first: Authorization;
  try { first = await options.authorize(false); }
  catch { return result('READ_FAILED','AUTHORIZATION_UNAVAILABLE'); }
  if (!first.allowed) return result('SKIPPED', first.reason);
  const p = first.payload;
  if (!valid(p)) return result('SKIPPED','INVALID_PUBLICATION_PAYLOAD');
  let read: ReadResult;
  try { read = await options.read(p) as ReadResult; }
  catch { return result('READ_FAILED','SHOPIFY_READ_FAILED'); }
  if (!read || read.errors || !read.data || !('translatableResource' in read.data))
    return result('READ_FAILED','SHOPIFY_READ_FAILED');
  const resource = read.data.translatableResource;
  if (!resource || resource.resourceId !== p.resourceId) return result('SKIPPED','RESOURCE_NOT_FOUND_OR_MISMATCH');
  if (!Array.isArray(resource.translatableContent) || !Array.isArray(resource.translations) ||
      resource.translations.some(t => !t || typeof t.key !== 'string' || typeof t.locale !== 'string'))
    return result('READ_FAILED','SHOPIFY_READ_INCOMPLETE');
  const fields = resource.translatableContent.filter(f => f?.key === p.key && f.locale === p.sourceLocale);
  if (fields.length !== 1 || fields[0].digest !== p.sourceDigest)
    return result('SKIPPED','SOURCE_DIGEST_MISMATCH');
  const existing = resource.translations.filter(t => t.key === p.key && t.locale === p.targetLocale);
  if (options.reconcileOnly) {
    // Reconciliation never sends a mutation; only exact confirmed global value.
    return existing.some(t => exact(t, p)) ? result('RECONCILED','SHOPIFY_VALUE_CONFIRMED') : result('UNCERTAIN','UNCERTAIN_NO_CONFIRMATION');
  }
  // Even an outdated or equal existing translation is protected on first write.
  if (existing.length) return result('SKIPPED','TARGET_ALREADY_EXISTS');
  let live: Authorization;
  try { live = await options.authorize(true); }
  catch { return result('UNCERTAIN','WRITE_PERMIT_UNCONFIRMED'); }
  if (!live.allowed) return live.reason === 'WRITE_PERMIT_DENIED' ? result('UNCERTAIN',live.reason) : result('SKIPPED',live.reason);
  if (JSON.stringify(live.payload) !== JSON.stringify(p)) return result('SKIPPED','SNAPSHOT_CHANGED');
  let written: WriteResult;
  try { written = await options.register(p) as WriteResult; }
  catch { return result('UNCERTAIN','SHOPIFY_WRITE_UNCONFIRMED'); }
  if (!written || written.errors) return result('UNCERTAIN','SHOPIFY_WRITE_UNCONFIRMED');
  const publication = written.data?.translationsRegister;
  if (!publication || !Array.isArray(publication.userErrors) || !Array.isArray(publication.translations))
    return result('UNCERTAIN','SHOPIFY_WRITE_UNCONFIRMED');
  if (publication.userErrors.length) return result('FAILED','SHOPIFY_USER_ERROR');
  if (!publication.translations.some(t => t && exact(t,p))) return result('UNCERTAIN','SHOPIFY_WRITE_UNCONFIRMED');
  return result('PUBLISHED','SHOPIFY_CONFIRMED');
}

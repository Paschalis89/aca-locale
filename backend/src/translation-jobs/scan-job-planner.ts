/** Planner metadata only: no translation bodies, provider calls or mutations. */
export type PlannerState = {
  status: string;
  field: { id: string; key: string; type: string; sourceDigest: string; translationExcluded?: boolean;
    resource: { shopifyResourceId: string } };
};
export type PlannerClaim = { id: string; jobId: string; fieldId: string; sourceDigest: string; status: string };
export const plannerGroups = ['resources', 'all', 'available', 'assigned', 'uri', 'translated', 'empty', 'excluded',
  'processing', 'review', 'approved', 'duplicates', 'resource-fields',
  'resources-needs-work', 'resources-assigned', 'resources-complete', 'resources-no-text'] as const;
type Category = 'available' | 'assigned' | 'uri' | 'translated' | 'empty' | 'excluded';
type Stage = 'processing' | 'review' | 'approved';
type Metrics = Record<Category | Stage | 'translatedText' | 'publishedByAca' | 'textTotal' | 'revisionOfTranslated' | 'duplicates', number>;
const zero = (): Metrics => ({ available: 0, assigned: 0, uri: 0, translated: 0, empty: 0, excluded: 0,
  processing: 0, review: 0, approved: 0, translatedText: 0, publishedByAca: 0, textTotal: 0,
  revisionOfTranslated: 0, duplicates: 0 });

export function snapshotKey(fieldId: string, digest: string) {
  return JSON.stringify([fieldId, digest]);
}
export function claimStage(status: string): Stage | null {
  if (status === 'APPROVED') return 'approved';
  if (status === 'VALIDATED' || status === 'NEEDS_REVIEW') return 'review';
  if (['PENDING','GENERATING','GENERATED'].includes(status)) return 'processing';
  return null;
}
export function buildScanPlanner(states: PlannerState[], claims: PlannerClaim[], availableIds: Set<string>) {
  const allClaims = new Map<string, PlannerClaim[]>();
  for (const claim of claims) {
    const key = snapshotKey(claim.fieldId, claim.sourceDigest);
    const current = allClaims.get(key) ?? [];
    current.push(claim);
    allClaims.set(key, current);
  }
  const metrics = zero();
  const byResource = new Map<string, Metrics>();
  const stages = { approved: 0, review: 1, processing: 2 };
  const fields = states.map(({field, status}) => {
    const gid = field.resource.shopifyResourceId;
    const matches = allClaims.get(snapshotKey(field.id, field.sourceDigest)) ?? [];
    const active = matches.filter(c => claimStage(c.status) !== null)
      .sort((a,b) => stages[claimStage(a.status)!] - stages[claimStage(b.status)!] || a.id.localeCompare(b.id));
    const text = field.type !== 'URI' && !field.translationExcluded;
    const stage = text && active.length ? claimStage(active[0].status) : null;
    const category: Category = status === 'EMPTY_SOURCE' ? 'empty' : field.translationExcluded ? 'excluded' : status === 'TRANSLATED' ? 'translated'
      : !text ? 'uri' : availableIds.has(field.id) ? 'available' : 'assigned';
    const resource = byResource.get(gid) ?? zero();
    byResource.set(gid, resource);
    for (const m of [metrics, resource]) {
      m[category]++;
      if (text && status !== 'EMPTY_SOURCE') m.textTotal++;
      if (category === 'translated' && text) {
        m.translatedText++;
        if (matches.some(c => c.status === 'PUBLISHED')) m.publishedByAca++;
        if (stage) m.revisionOfTranslated++;
      }
      if (stage) m[stage]++;
      if (text && active.length > 1) m.duplicates++;
    }
    return { id: field.id, gid, key: field.key, type:field.type, status, category, stage,
      claims: text ? active.map(c => ({ id: c.id, jobId: c.jobId, status: c.status })) : [],
      duplicate: text && active.length > 1 };
  });
  const totals = { total: byResource.size, needsWork: 0, assignedOnly: 0, complete: 0, noText: 0 };
  const resources = Array.from(byResource, ([gid, m]) => {
    // Mutually exclusive resource buckets. Revisions of translated fields remain visible.
    const bucket: 'needsWork' | 'assignedOnly' | 'complete' | 'noText' = m.available ? 'needsWork' : (m.assigned || m.revisionOfTranslated) ? 'assignedOnly'
      : m.textTotal ? 'complete' : 'noText';
    totals[bucket]++;
    return { gid, ...m, bucket };
  });
  const priority = { needsWork: 0, assignedOnly: 1, complete: 2, noText: 3 };
  resources.sort((a,b) => priority[a.bucket] - priority[b.bucket] || a.gid.localeCompare(b.gid));
  return { metrics, totals, fields, resources };
}

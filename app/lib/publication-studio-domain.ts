/** Exact ACA proposal identity; never infer a live verification from an ACA status. */
export type PublicationTarget = {
  id: string; kind: "STANDARD" | "THEME"; workId: string; field: string;
  resourceId: string; locale: string; revision?: string | null;
  status: string; blocked?: boolean;
};
export type PublicationCheck = {
  state: "READY" | "VERIFIED" | "ATTENTION" | "UNCERTAIN";
  snapshot?: string; checkedAt?:string; verifiedAt?: string; reason?: string; actualValue?: string | null;
};
export const PUBLICATION_BATCH_LIMIT = 10;
export function publicationDestination(target: PublicationTarget) {
  return JSON.stringify([target.resourceId, target.field, target.locale]);
}
export function batchEligible(target: PublicationTarget, check?: PublicationCheck) {
  return target.status === "APPROVED" && !target.blocked &&
    Boolean(target.resourceId && target.field && target.locale) && check?.state !== "UNCERTAIN";
}
/** Refuse duplicate global destinations rather than choosing an arbitrary version. */
export function validPublicationBatch(targets: PublicationTarget[]) {
  return targets.length > 0 && targets.length <= PUBLICATION_BATCH_LIMIT &&
    new Set(targets.map(t => t.id)).size === targets.length &&
    new Set(targets.map(publicationDestination)).size === targets.length;
}
export function needsPublicationAttention(check?: PublicationCheck) {
  return check?.state === "ATTENTION" || check?.state === "UNCERTAIN";
}

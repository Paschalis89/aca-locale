import { createHash } from "node:crypto";

/** Snapshot is a concurrency guard, not authorization. Recompute from fresh
 * tenant-owned approval and live global target immediately before any write. */
export function publicationSnapshot(identity: unknown[], target: unknown) {
  return createHash("sha256").update(JSON.stringify([identity, target])).digest("hex");
}
export function inspectPublicationTarget(rows: unknown, key: string, locale: string, value: string) {
  if (!Array.isArray(rows)) return { ok: false as const };
  const existing = rows.filter(t => t?.key === key && t?.locale === locale && !t.market?.id);
  if (existing.length > 1 || existing.some(t => typeof t.value !== "string" || typeof t.outdated !== "boolean")) return { ok: false as const };
  const target = existing.length ? { value: existing[0].value as string, outdated: existing[0].outdated as boolean } : null;
  const alreadyCurrent = target !== null && target.value === value && !target.outdated;
  return { ok: true as const, target, alreadyCurrent,
    conflicts: target !== null && !target.outdated && target.value.trim() !== "" && target.value !== value };
}

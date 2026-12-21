import { createHash } from "node:crypto";

// The caller has already checked source identity and digest. Compare only the
// global target translation; market-specific overrides are never modified.
export function revisionTargetMatches(
  expectedTargetDigest: string | null,
  translations: unknown, key: string, locale: string, replacement: string,
): boolean {
  if (!Array.isArray(translations)) return false;
  const rows = translations.filter(row => row?.key === key && row?.locale === locale && !row.market?.id);
  if (rows.length === 0) return expectedTargetDigest === null;
  if (rows.length !== 1 || typeof rows[0].value !== "string") return false;
  const row=rows[0];
  return (row.value===replacement && row.outdated!==true) ||
    createHash("sha256").update(row.value).digest("hex") === expectedTargetDigest;
}

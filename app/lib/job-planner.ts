export const MAX_JOB_FIELDS = 500;
export type BatchMode = "all" | "custom";

/** The preview is advisory. Admission rechecks eligibility under a DB lock. */
export function plannedJobSize(available: number | undefined, mode: BatchMode, requested: number) {
  if (!Number.isSafeInteger(available) || !available || available < 0) return 0;
  const capacity = Math.min(available, MAX_JOB_FIELDS);
  if (mode === "all") return capacity;
  return Number.isInteger(requested) && requested >= 1 && requested <= capacity ? requested : 0;
}

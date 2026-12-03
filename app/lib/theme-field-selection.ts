/** R4.7A: read-only selection of translatable theme text; never a job or publish payload. */
export type ThemeCandidateField = {
  key: string;
  type: string;
  status: string;
  sourceLocale: string;
  digest: string | null;
  sourcePreview: string;
};

const TEXT_TYPES = new Set(["SINGLE_LINE_TEXT_FIELD", "MULTI_LINE_TEXT_FIELD", "RICH_TEXT_FIELD"]);

export function isSelectableThemeText(field: ThemeCandidateField): boolean {
  return (field.status === "MISSING" || field.status === "OUTDATED") &&
    TEXT_TYPES.has(field.type) && field.sourceLocale === "it" &&
    typeof field.digest === "string" && field.digest.length > 0 &&
    field.sourcePreview.trim().length > 0;
}

export function themeSelectionSummary(fields: ThemeCandidateField[], keys: string[]) {
  const selected = new Set(keys);
  return {
    availableOnCurrentPage: fields.filter(isSelectableThemeText).length,
    selectedOnCurrentPage: fields.filter(f => selected.has(f.key) && isSelectableThemeText(f)).length,
  };
}

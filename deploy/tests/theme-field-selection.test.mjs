import test from "node:test";
import assert from "node:assert/strict";
import { isSelectableThemeText, themeSelectionSummary } from "../../app/lib/theme-field-selection.ts";

const field = (changes = {}) => ({
  key: "title", type: "SINGLE_LINE_TEXT_FIELD", status: "MISSING",
  sourceLocale: "it", digest: "sha256-test", sourcePreview: "Tutte le opere", ...changes
});

test("only missing/outdated Italian text with digest is selectable", () => {
  assert.equal(isSelectableThemeText(field()), true);
  assert.equal(isSelectableThemeText(field({ status: "OUTDATED", type: "RICH_TEXT_FIELD" })), true);
  for (const changes of [
    { type: "FILE_REFERENCE" }, { type: "URI" }, { type: "JSON" },
    { status: "TRANSLATED" }, { status: "EMPTY_SOURCE" },
    { sourceLocale: "en" }, { digest: null }, { sourcePreview: "   " },
  ]) assert.equal(isSelectableThemeText(field(changes)), false, JSON.stringify(changes));
});

test("selection summary excludes technical and already translated fields", () => {
  const fields = [field({ key: "title" }), field({ key: "image", type: "FILE_REFERENCE" }), field({ key: "body", status: "OUTDATED" })];
  assert.deepEqual(themeSelectionSummary(fields, ["title", "image"]), { availableOnCurrentPage: 2, selectedOnCurrentPage: 1 });
});

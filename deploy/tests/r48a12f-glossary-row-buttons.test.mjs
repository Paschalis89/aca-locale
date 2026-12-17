import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('app/routes/app._index.tsx', 'utf8');
const start = src.indexOf('<div className="aca-glossary-actions">');
assert.ok(start >= 0);
const actions = src.slice(start, src.indexOf('</div>', start));

test('glossary row actions are shared native buttons with the original handlers and busy guard', () => {
  assert.equal((actions.match(/<button\b/g) || []).length, 4);
  assert.equal((actions.match(/type="button"/g) || []).length, 4);
  assert.equal((actions.match(/className="aca-btn aca-glossary-row-button(?: aca-glossary-row-danger)?"/g) || []).length, 4);
  assert.equal((actions.match(/disabled=\{Boolean\(busyAction\)\}/g) || []).length, 4);
  assert.match(actions, /onClick=\{\(\) => editGlossaryEntry\(entry\)\}/);
  assert.match(actions, /editGlossaryEntry\(entry\);setEditingGlossaryEntryId\(null\);/);
  assert.match(actions, /toggleGlossaryEntry\(entry\)/);
  assert.match(actions, /entry.enabled \? "Disable" : "Enable"/);
  assert.match(actions, /className="aca-btn aca-glossary-row-button aca-glossary-row-danger"\s+disabled=\{Boolean\(busyAction\)\} onClick=\{\(\) => void deleteGlossaryEntry\(entry\)\}/);
});

test('glossary row buttons wrap, use a compact non-underlined style, and keep a distinct delete action', () => {
  assert.match(src, /\.aca-glossary-actions \{[^}]*flex-wrap: wrap;[^}]*\}/);
  assert.match(src, /\.aca-glossary-workspace \.aca-glossary-actions \.aca-glossary-row-button \{[^}]*min-height: 34px;[^}]*text-decoration: none;[^}]*\}/);
  assert.match(src, /\.aca-glossary-actions \.aca-glossary-row-danger \{ color: \$\{ACA.danger\}; background: #FFF1F1; border-color:/);
  assert.match(src, /\.aca-glossary-actions \.aca-glossary-row-danger:hover:not\(:disabled\)/);
  assert.doesNotMatch(src, /\.aca-glossary-actions button \{[^}]*text-decoration: underline/);
  assert.doesNotMatch(actions, /aca-danger-link/);
});

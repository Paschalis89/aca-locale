import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync('app/routes/app._index.tsx','utf8');
const section = (start,end) => src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)+1));
const deletion=section('  const deleteGlossaryEntry =','  const exportGlossaryCsv =');
const translation=section('  const testGlossaryTranslation =','  const canReviewJob =');
const dialog=section('function GlossaryConfirmDialog(','type BudgetConfirmation =');
test('glossary confirmations are in-app and require explicit consent before provider calls or deletion',()=>{
 for (const [body,kind,method] of [[deletion,'delete','DELETE'],[translation,'translate','POST']]) {
   assert.doesNotMatch(body,/window\.(confirm|alert)/);
   assert.match(body,/if \(busyAction \|\| glossaryConfirmation/);
   const methodIndex = body.search(new RegExp(`method:\\s*"${method}"`));
   assert.ok(methodIndex > body.indexOf(`kind: "${kind}"`));
   assert.match(body,/confirm: async \(\) =>/);
 }
 assert.match(translation,/const sourceValue = glossaryTestSource/);
 assert.match(translation,/const targetLocale = glossaryTestLocale/);
 assert.match(translation,/confirmProviderUsage:true/);
 assert.match(translation,/glossaryPreview.conflicts.length/);
 assert.match(translation,/glossaryTestSource.length>2000/);
 assert.match(src,/onCancel=\{\(\) => setGlossaryConfirmation\(null\)\}/);
 assert.match(src,/const confirm = glossaryConfirmation.confirm;\s+setGlossaryConfirmation\(null\);\s+void confirm\(\)/);
});
test('custom modal supports Esc, accessible labels, focus, busy and double-submit guards',()=>{
 assert.match(dialog,/node.showModal\(\)/);
 assert.match(dialog,/aria-labelledby="aca-glossary-confirm-title"/);
 assert.match(dialog,/aria-describedby="aca-glossary-confirm-text"/);
 assert.match(dialog,/event.preventDefault\(\); onCancel\(\)/);
 assert.match(dialog,/autoFocus onClick=\{onCancel\}/);
 assert.match(dialog,/previousFocus.focus\(\)/);
 assert.match(dialog,/if \(submitted.current \|\| disabled\) return; submitted.current = true; onConfirm\(\)/);
 assert.match(dialog,/aca-glossary-confirm-danger/);
 assert.doesNotMatch(dialog,/apiCall\(|window\.(confirm|alert)/);
});

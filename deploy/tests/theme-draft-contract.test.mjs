import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(file, 'utf8');

test('ThemeDraft remains separate from executable TranslationJob and BullMQ', () => {
  const schema = read('backend/prisma/schema.prisma');
  const route = read('app/routes/api.shopify.theme-drafts.ts');
  const service = read('backend/src/translation-jobs/theme-translation-drafts.service.ts');
  assert.match(schema, /model ThemeTranslationDraft \{/);
  assert.match(service, /themeTranslationDraft\.create\(/);
  assert.doesNotMatch(service, /translationJob\.create\(|\.enqueue\(|translationsRegister|translateWithDeepL/);
  assert.doesNotMatch(route, /translationsRegister|\.enqueue\(/);
});

test('Shopify gateway re-reads live field values and digests before draft storage', () => {
  const route = read('app/routes/api.shopify.theme-drafts.ts');
  assert.match(route, /translatableResource\(resourceId: \$id\)/);
  assert.match(route, /theme\(id: \$themeId\)/);
  assert.match(route, /translatableContent \{ key value locale type digest \}/);
  assert.match(route, /selectedFields\.push\(\{ key, digest: field\.digest \}\)/);
  assert.match(route, /excludedReason\(field\)/);
  assert.match(route, /translation\?\.value\?\.trim\(\) && !translation\.outdated/);
});

test('Database uniqueness is scoped to shop and resource/locale', () => {
  const schema = read('backend/prisma/schema.prisma');
  const sql = read('backend/prisma/migrations/20261203173000_theme_translation_drafts/migration.sql');
  assert.match(schema, /@@unique\(\[shopId, targetLocale, resourceGid\]\)/);
  assert.match(sql, /CREATE UNIQUE INDEX/);
  assert.match(sql, /ON DELETE CASCADE/);
});

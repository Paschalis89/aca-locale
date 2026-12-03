import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const service = read('backend/src/translation-jobs/theme-draft-translation.service.ts');
const gateway = read('app/routes/api.shopify.theme-drafts.ts');
const controller = read('backend/src/translation-jobs/theme-translation-drafts.controller.ts');

test('Theme field execution is isolated from global job queue and Shopify publishing', () => {
  assert.match(service, /status: 'TRANSLATING'/);
  assert.match(service, /getProvider\('DEEPL'\)/);
  assert.doesNotMatch(service, /translationJob\.(create|update)|queue\.add|translationsRegister|publishTranslation/);
  assert.match(controller, /translate-next/);
});
test('only freshly attested Shopify values/digests reach DeepL', () => {
  assert.match(gateway, /admin\.graphql/);
  assert.match(gateway, /field\.digest !== next\.digest/);
  assert.match(gateway, /createHmac\("sha256"/);
  assert.match(service, /timingSafeEqual/);
  assert.match(service, /stale Shopify digest/);
});
test('translation validation and human review remain mandatory; no publish API', () => {
  assert.match(service, /this\.validator\.validate/);
  assert.match(service, /itemStatus = result\.passed \? 'NEEDS_REVIEW'/);
  assert.match(service, /Only validated translations can be reviewed/);
  assert.doesNotMatch(controller, /publication|publish/);
});

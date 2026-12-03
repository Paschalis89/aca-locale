import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../../app/routes/api.shopify.theme-translation-resource.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
let graphqlResponse = null;
let graphqlVariables = null;
const sandbox = {
  exports: {}, URL, URLSearchParams, Response, console,
  require(name) {
    if (name === '../shopify.server') return {
      authenticate: { admin: async () => ({ admin: { graphql: async (_query, args) => {
        graphqlVariables = args.variables;
        return { json: async () => graphqlResponse };
      } } }) },
    };
    throw Error(`Unexpected dependency ${name}`);
  },
};
vm.runInNewContext(js, sandbox, { filename: 'api.shopify.theme-translation-resource.ts' });
const { parseThemeResourceId, loader } = sandbox.exports;
const theme = '191569199431';
const ceramic = `gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=${theme}`;

const validIds = [
  ceramic,
  `gid://shopify/OnlineStoreThemeJsonTemplate/404?theme_id=${theme}`,
  `gid://shopify/OnlineStoreThemeSectionGroup/footer-group?theme_id=${theme}`,
  `gid://shopify/OnlineStoreThemeLocaleContent/${theme}`,
  `gid://shopify/OnlineStoreThemeSettingsDataSections/${theme}`,
  `gid://shopify/OnlineStoreThemeSettingsCategory/Social+media?theme_id=${theme}&first_setting_id=social_facebook_link`,
];
const invalidIds = [
  'gid://shopify/Product/42',
  `gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic`,
  `gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=${theme}&theme_id=123`,
  `gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=abc`,
  `gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=${theme}&other=1`,
  `gid://shopify/OnlineStoreThemeJsonTemplate/../secrets?theme_id=${theme}`,
  `gid://shopify/OnlineStoreThemeJsonTemplate/collection.collection_ceramic?theme_id=${theme}#fragment`,
  `gid://shopify/OnlineStoreThemeLocaleContent/${theme}?theme_id=${theme}`,
];

test('accepts Shopify theme GIDs with named templates and query IDs', () => {
  for (const id of validIds) assert.ok(parseThemeResourceId(id), id);
  assert.equal(parseThemeResourceId(ceramic).themeId, theme);
});
test('rejects malformed, unauthorized, mixed and ambiguous GIDs', () => {
  for (const id of invalidIds) assert.equal(parseThemeResourceId(id), null, id);
});
test('explorer reads specified theme resource with digest and no writes', async () => {
  graphqlResponse = { data: { translatableResource: {
    resourceId: ceramic,
    translatableContent: [
      { key: 'title', value: 'Ceramiche di Vietri', locale: 'it', type: 'SINGLE_LINE_TEXT_FIELD', digest: 'abc123' },
      { key: 'description', value: 'Tutte le opere', locale: 'it', type: 'MULTI_LINE_TEXT_FIELD', digest: 'def456' },
    ],
    translations: [{ key: 'title', value: 'Vietri Ceramics', outdated: false, market: null }],
  } } };
  const params = new URLSearchParams({ resourceId: ceramic, locale: 'en', page: '1' });
  const result = await loader({ request: new Request(`https://locale.test/api/shopify/theme-translation-resource?${params}`) });
  assert.equal(result.status, 200);
  const json = await result.json();
  assert.equal(json.readOnly, true);
  assert.equal(json.themeId, theme);
  assert.equal(json.totalFields, 2);
  assert.equal(json.fields[0].digest, 'abc123');
  assert.equal(json.fields[0].status, 'TRANSLATED');
  assert.equal(json.fields[1].status, 'MISSING');
  assert.equal(graphqlVariables.resourceId, ceramic);
});
test('invalid GID is rejected before GraphQL call', async () => {
  graphqlVariables = null;
  const params = new URLSearchParams({ resourceId: 'gid://shopify/Product/42', locale: 'en' });
  const result = await loader({ request: new Request(`https://locale.test/api/shopify/theme-translation-resource?${params}`) });
  assert.equal(result.status, 400);
  assert.equal(graphqlVariables, null);
});

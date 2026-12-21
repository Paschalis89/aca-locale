import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const identity=await import(new URL('../../app/lib/theme-resource-identity.ts',import.meta.url));
const domainUrl='data:text/javascript;base64,'+Buffer.from(ts.transpileModule(read('app/lib/theme-studio-domain.ts'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace('"./theme-resource-identity"',JSON.stringify(new URL('../../app/lib/theme-resource-identity.ts',import.meta.url).href))).toString('base64');
const {belongsToTheme,classifyThemeField,countFields,excludedReason}=await import(domainUrl);
const theme='191569199431';
const gids=[
  `gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=${theme}`,
  `gid://shopify/OnlineStoreThemeSectionGroup/footer-group?theme_id=${theme}`,
  `gid://shopify/OnlineStoreThemeLocaleContent/${theme}`,
  `gid://shopify/OnlineStoreThemeSettingsDataSections/${theme}`,
  `gid://shopify/OnlineStoreThemeSettingsCategory/Social+media?theme_id=${theme}&first_setting_id=heading`,
  `gid://shopify/OnlineStoreThemeAppEmbed/reviews?theme_id=${theme}`
];
const f=(key,value='Testo italiano')=>({key,value,type:'SINGLE_LINE_TEXT_FIELD',locale:'it',digest:'abc'});
test('12T: six strict theme resource identities are isolated to the selected theme',()=>{
  assert.equal(new Set(gids.map(id=>belongsToTheme(id,theme))).size,6);
  for(const id of gids){assert.ok(belongsToTheme(id,theme));assert.equal(belongsToTheme(id,'123456'),null);}
  assert.equal(belongsToTheme(gids[0]+'&theme_id=123',theme),null);
  assert.equal(belongsToTheme('gid://shopify/Collection/12',theme),null);
  assert.equal(read('app/lib/theme-resource-identity.ts'),read('backend/src/translation-jobs/theme-resource-identity.ts'));
  assert.ok(identity.parseThemeResourceId(gids[0]));
});
test('12T: coverage separates available, assigned, outdated and technical fields; ignores market-only translation',()=>{
  const draft={id:'a',resourceGid:gids[0],status:'DRAFT',archived:false,fields:[{key:'pending',status:'NEEDS_REVIEW'}]};
  const rows=[
    classifyThemeField(f('one'),[]),classifyThemeField(f('pending'),[],draft),
    classifyThemeField(f('old'),[{key:'old',value:'Old',outdated:true}]),
    classifyThemeField(f('current'),[{key:'current',value:'Current',outdated:false}]),
    classifyThemeField(f('market'),[{key:'market',value:'Market',outdated:false,market:{id:'m'}}]),
    classifyThemeField({...f('url'),type:'URI'},[]),classifyThemeField(f('empty',''),[]),
    classifyThemeField(f('blocked'),[],{...draft,archived:true}),
    classifyThemeField(f('ambiguous'),[{key:'ambiguous',value:'One',outdated:false},{key:'ambiguous',value:'Two',outdated:false}])
  ];
  assert.deepEqual(countFields(rows),{fields:9,translated:1,missing:4,outdated:1,excluded:3,assigned:1,available:3,blocked:1});
  assert.equal(excludedReason(f('liquid','{{ customer.name }}')),'TECHNICAL');
  assert.equal(excludedReason(f('script','<script>bad</script>')),'TECHNICAL');
  assert.equal(excludedReason({...f('noDigest'),digest:undefined}),'LIMIT');
});
test('12T/12U: scanner discovers by category, loads exact scoped IDs, no provider or mutations',()=>{
  const scan=read('app/routes/api.shopify.theme-studio.ts');
  const catalog=read('app/lib/theme-catalog.server.ts');
  assert.match(catalog,/theme\(id:\$themeId\)/);
  assert.match(catalog,/translatableResources\(first:25,resourceType:\$resourceType,after:\$after\)/);
  assert.match(catalog,/identity.themeId !== numericId/);
  assert.match(catalog,/belongsToTheme\(id, numericId\) !== category/);
  assert.match(catalog,/translatableResourcesByIds\(resourceIds:\$ids,first:\$first\)/);
  assert.match(scan,/theme-drafts\/index/);
  assert.doesNotMatch(scan+catalog,/mutation |translationsRegister|translate-next|method:"POST"/);
  const gateway=read('app/routes/api.shopify.theme-drafts.ts');
  assert.match(gateway,/themeCategory\(draft.resourceGid\) !== draft.resourceType/);
  assert.match(gateway,/excludedReason\(field\)/);
  assert.match(gateway,/existing\[0\]\.value !== item.translatedValue/);
});
test('12T: append uses existing canonical draft, locks updates and preserves history',()=>{
  const be=read('backend/src/translation-jobs/theme-translation-drafts.service.ts');
  assert.match(be,/keys.includes\(f.key\)/);
  assert.match(be,/updatedAt: existing.updatedAt/);
  assert.match(be,/selectedFields: \[\.\.\.fields, \.\.\.dto.selectedFields\]/);
  assert.match(be,/archive\?\.action === 'ARCHIVE'/);
  assert.doesNotMatch(be,/deleteMany|translationsRegister|translationJob\.create\(/);
});
test('12T: contextual AI requires confirmation, validates proposal and records token usage without applying or approving',()=>{
  const ai=read('backend/src/translation-jobs/theme-ai-review.service.ts');
  assert.match(ai,/input\?\.confirm!==true/);
  assert.match(ai,/resolveRulesForText/);
  assert.match(ai,/isReviewableValidation/);
  assert.match(ai,/checkCorrection/);
  assert.match(ai,/stage:'AI_REVIEW'/);
  assert.match(ai,/item.aiReview=aiReview/);
  assert.doesNotMatch(ai,/item\.translatedValue\s*=|item\.itemStatus\s*=|translationsRegister/);
  const ui=read('app/routes/app._index.tsx');
  assert.match(ui,/ThemeTranslationStudio/);
  assert.match(ui,/Usa proposta nell’editor/);
  assert.match(ui,/revision:field.reviewRevision\?\?null,confirm:true/);
});

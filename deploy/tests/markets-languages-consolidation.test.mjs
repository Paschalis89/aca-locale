import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src=readFileSync(new URL('../../app/routes/app._index.tsx',import.meta.url),'utf8');
const studio=readFileSync(new URL('../../app/lib/markets-localization-studio.tsx',import.meta.url),'utf8');
test('Languages navigation item removed',()=>assert.doesNotMatch(src,/id: "languages", label: "Languages"/));
test('sync moved into markets section',()=>{
  assert.match(src, /activeTab==="markets"&&<MarketActions[^\n]*sync=\{\(\)=>void syncShopifyConfiguration\(\)\}/);
  assert.match(studio, /onClick=\{sync\}/);
  assert.match(src, /apiCall\("\/api\/shopify\/sync", \{ method: "POST" \}\)/);
});
test('languages displayed from live Shopify locales',()=>{
  assert.match(src,/locales=\{liveLocales\}/);
  assert.match(studio,/filterLocales\(locales\?\?\[\],query,filter,language\)/);
  assert.match(studio,/rows\.map\(item/);
});
test('successful sync has user-visible timestamp',()=>{
  assert.match(src,/await apiCall\("\/api\/shopify\/sync", \{ method: "POST" \}\);\s*setShopifySyncAt\(new Date\(\).toISOString\(\)\);/);
  assert.match(studio,/Last sync in this session/);
  assert.match(studio,/syncAt\?time\(syncAt\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file,existsSync} from 'node:fs';
const ui=file('app/routes/app._index.tsx','utf8'),results=file('app/lib/store-content-studio.tsx','utf8');
test('13D.2.1 SEO opens and prefills the normal scanner then runs exactly once',()=>{
 const open=ui.split('const openSeoScan =')[1].split('const copyDebugJson')[0];
 for(const expected of ['setScannerResourceType(target.resourceType)','setScannerLocale(target.locale)','setTargetedProductScan(true)','setScannerProductId(target.gid)','setScannerMode("STORE")','setActiveTab("scanner")','await scanStore(target)'])assert.ok(open.includes(expected),expected);
 assert.equal((open.match(/await scanStore\(target\)/g)||[]).length,1);
 assert.doesNotMatch(ui,/<SeoResourceScan|setSeoScanTarget/);
 assert.equal(existsSync('app/lib/seo-resource-scan.tsx'),false);
 assert.match(ui,/if\(cancelled\|\|scanPinnedRef.current\)return/);
});
test('13D.2.1 no broad fallback, matching persisted scope before showing normal results',()=>{
 const scan=ui.split('const scanStore =')[1].split('const syncShopifyConfiguration')[0];
 assert.match(scan,/targetedProductScan&&!singleGid/);
 const exact=scan.split('if(exact){')[1].split('if\(!standardResourceTypes.includes\(scannerResourceType\)\)return')[0];
 assert.match(exact,/isSeoScanResource\(exact.resourceType,exact.gid\)/);
 assert.match(exact,/\/api\/shopify\/seo-resource-scan/);
 assert.match(exact,/matchesSeoScan\(exact,data\)/);
 assert.match(exact,/scopeKey:scanAvailabilityKey\(exact.resourceType,exact.locale,exact.gid\)/);
 assert.doesNotMatch(exact,/scan-snapshot|translatable-resources|createJob/);
 assert.match(ui,/const showingScan = \(!targetedProductScan\|\|!!singleGid\)&&scannerResult\?\.scopeKey===scanKey/);
 assert.match(ui,/<StoreContentResults key=\{scanKey\}/);
});
test('13D.2.1 exact job scopes are preserved and restricted resources stay read only',()=>{
 assert.match(ui,/shopifyResourceIds:\[resourceId\]/);
 assert.match(ui,/targetedProductScan&&\(!singleGid\|\|ids.length!==1\|\|ids\[0\]!==singleGid\)/);
 assert.match(ui,/canCreate=\{standardResourceTypes.includes\(scannerResourceType\)\}/);
 assert.match(results,/if\(!canCreate\|\|lock.current/);
 assert.match(results,/canCreate&&<input type="checkbox"/);
 assert.match(results,/canCreate&&c.available>0/);
 assert.match(results,/p.get\("resource"\)\?\?p.get\("product"\)/);
});

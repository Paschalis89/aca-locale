import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(path,"utf8");
const ui=read("app/routes/app._index.tsx");
test("12K previews only the authenticated shop and never enqueues",()=>{
 const controller=read("backend/src/translation-jobs/translation-jobs.controller.ts");
 assert.match(controller,/@UseGuards\(ShopifyAuthGuard\)/);
 assert.match(controller,/availability\(shop.shopDomain/);
 const jobs=read("backend/src/translation-jobs/translation-jobs.service.ts");
 const body=jobs.slice(jobs.indexOf("async availability("),jobs.indexOf("async create("));
 assert.match(body,/filterUnclaimedSnapshots/);
 assert.match(body,/RepeatableRead/);
 assert.doesNotMatch(body,/\.(create|update|delete|enqueue)\(/);
 assert.match(read("app/routes/api.backend.translation-availability.ts"),/authorization/);
});
test("12K resource reads use Shopify auth, locale roots and no mutation",()=>{
 const route=read("app/routes/api.shopify.resource-links.ts");
 assert.match(route,/authenticate.admin\(request\)/);
 assert.match(route,/rootUrls/);
 assert.doesNotMatch(route,/mutation|translationsRegister|publishApproved/);
 const store=read("app/lib/store-content-studio.tsx");
 assert.match(store,/<ResourceLinks gid=\{resource.gid\}/);
 assert.match(store,/<ResourceLinks gid=\{f.gid\}/);
 assert.ok(ui.split("<ResourceLinks ").length>=5);
});
test("12K checks current scope before admission and keeps product QA narrow",()=>{
 assert.match(ui,/if \(!canCreateNow\) return/);
 assert.match(ui,/disabled=\{!canCreateNow\}/);
 assert.match(ui,/scannerResult\?\.scopeKey===scanKey/);
 assert.match(ui,/normalizeProductId\(scannerProductId, shop\)/);
 assert.match(ui,/setTargetedProductScan\(targetedProductScan\|\|next==="PRODUCT"\|\|!standardResourceTypes.includes\(next\)\)/);
 assert.match(read("app/lib/scan-availability.tsx"),/controller.abort\(\)/);
});

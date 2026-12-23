import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = p => readFileSync(resolve(root,p), "utf8");
const gateway=read("app/routes/api.shopify.theme-drafts.ts");
const ui=read("app/routes/app._index.tsx");
const backend=read("backend/src/translation-jobs/theme-draft-translation.service.ts");
const controller=read("backend/src/translation-jobs/theme-translation-drafts.controller.ts");
test("single field publication has explicit confirmed user action",()=>{
 assert.match(gateway,/"publish-approved","publication-preflight","verify-published"/);
 assert.match(gateway,/requested\.confirm !== true/);
 const publish=ui.slice(ui.indexOf('const publishApprovedThemeField'),ui.indexOf('const loadShopifyThemeInventory'));
 assert.match(publish,/setReviewConfirmation/);
 assert.match(publish,/confirm:true/);
 assert.match(ui,/reviewConfirmation\?<ReviewConfirmDialog/);
 assert.match(ui,/publishApprovedThemeField/);
});
test("only validated and approved saved proposals are eligible",()=>{
 assert.match(gateway,/item\.itemStatus !== "APPROVED"/);
 assert.match(gateway,/item\.validationPassed !== true/);
 assert.match(ui,/selectedThemeReview\.field\.itemStatus === "APPROVED"/);
});
test("Shopify source digest and exact text reverified before mutation",()=>{
 assert.match(gateway,/source\.digest !== item\.digest/);
 assert.match(gateway,/source\.value !== item\.sourceValue/);
 assert.ok(gateway.indexOf("source.digest !== item.digest") < gateway.indexOf("mutation AcaThemePublish"));
});
test("existing current global translation is never silently overwritten",()=>{
 assert.match(gateway,/EXISTING_TRANSLATION/);
 assert.match(gateway,/existing\[0\]\.value !== item\.translatedValue/);
});
test("Shopify translationRegister uses supplied digest and only global translation",()=>{
 assert.match(gateway,/translationsRegister\(resourceId: \$resourceId/);
 assert.match(gateway,/translatableContentDigest: item\.digest/);
 assert.doesNotMatch(gateway,/marketId: /);
});
test("re-read Shopify and compare exact approved text before recording",()=>{
 assert.match(gateway,/readBackShopifyTranslation/);
 assert.match(gateway,/verification\.status !== "VERIFIED"/);
 assert.ok(gateway.indexOf('verification.status !== "VERIFIED"') < gateway.indexOf('record-publication'));
});
test("receipt is HMAC attested and shop-scoped with optimistic lock",()=>{
 assert.match(gateway,/X-ACA-Theme-Signature/);
 assert.match(backend,/timingSafeEqual\(expected, actual\)/);
 assert.match(backend,/shopId: draft\.shopId, updatedAt: draft\.updatedAt/);
 assert.match(controller,/@Post\(':id\/record-publication'\)/);
});
test("published proposal is persisted separately, draft publisher cannot silently retrigger DeepL",()=>{
 assert.match(backend,/item\.itemStatus = 'PUBLISHED'/);
 assert.match(backend,/!\['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED'\]\.includes/);
 assert.match(ui,/itemStatus === "PUBLISHED"/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDeepLQuota, readDeepLQuota } from '../../backend/src/ai/provider-quota.ts';
import { coverageMessage, localizePricingError } from '../../app/lib/provider-quota-ui.ts';
const read = p => readFileSync(new URL('../../'+p, import.meta.url), 'utf8');
test('quota thresholds, over-limit, zero use, and invalid data', () => {
  for (const [used, threshold] of [[0,0],[49,0],[50,50],[80,80],[90,90],[100,100],[120,100]]) {
    const q = parseDeepLQuota({character_count:used,character_limit:100});
    assert.equal(q.threshold,threshold); assert.equal(q.remaining,Math.max(0,100-used));
  }
  for (const value of [null,{}, {character_count:0,character_limit:0},{character_count:-1,character_limit:10},{character_count:'0',character_limit:10},{character_count:Infinity,character_limit:10}]) assert.equal(parseDeepLQuota(value),null);
});
test('quota reads official usage only; failures never become zero or expose raw body', async () => {
  let calls=0;
  const mock=async (url,init)=>{calls++;assert.equal(url.href,'https://api-free.deepl.com/v2/usage');assert.equal(init.headers.Authorization,'DeepL-Auth-Key fake');assert.equal(init.redirect,'error');return Response.json({character_count:4712,character_limit:1000000,secret:'ignore'});};
  const q=await readDeepLQuota('https://api-free.deepl.com','fake',mock);
  assert.equal(q.remaining,995288);assert.equal(q.secret,undefined);
  assert.equal(await readDeepLQuota('https://evil.example','fake',mock),null);assert.equal(calls,1);
  assert.equal(await readDeepLQuota('https://api.deepl.com','fake',async()=>new Response('secret',{status:403})),null);
  assert.equal(await readDeepLQuota('https://api.deepl.com','fake',async()=>{throw Error('secret');}),null);
});
test('unknown usage alone does not suggest configuring rates; localization preserves explicit zero',()=>{
  assert.doesNotMatch(coverageMessage(0,4,'it'),/tariffe/);assert.match(coverageMessage(2,4,'it'),/2 eventi.*4 eventi/);assert.match(coverageMessage(0,4,'en'),/4 events with unknown usage/);
  assert.equal(localizePricingError('DEEPL:*: enter at least one rate.','it'),'DEEPL:*: inserisci almeno una tariffa.');
});
test('account quota is single active merchant, authenticated and read-only; historical estimates remain identified',()=>{
 const service=read('backend/src/ai/provider-quota.service.ts'); const controller=read('backend/src/ai/ai.controller.ts');const proxy=read('app/routes/api.backend.ai-providers-quota.ts');const usage=read('backend/src/translation-jobs/translation-jobs.service.ts');
 assert.match(service,/shops.length !== 1/);assert.match(service,/shops\[0\].shopifyDomain !== shopDomain/);assert.match(service,/60_000/);assert.doesNotMatch(service,/\.update\(|\.create\(|\.delete\(/);
 assert.match(controller,/@UseGuards\(ShopifyAuthGuard\)/);assert.match(controller,/@Get\('providers\/quota'\)/);assert.match(proxy,/authenticate.admin/);assert.match(proxy,/no-store/);
 assert.match(usage,/event.pricingVersion\?\.startsWith\("backfill:"\)/);assert.match(usage,/if \(event.usageKnown\) bucket.knownUsageUnpricedEvents/);
});

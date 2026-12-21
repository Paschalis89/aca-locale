import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=(p)=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');

test('12Q routes the exact editor value through the same authenticated server validator',()=>{
  const controller=read('backend/src/translation-jobs/translation-jobs.controller.ts');
  const service=read('backend/src/translation-human-review/translation-human-review.service.ts');
  const proxy=read('app/routes/api.backend.translation-jobs.$jobId.items.$itemId.check.ts');
  const app=read('app/routes/app._index.tsx');
  assert.match(controller,/@Post\(':jobId\/items\/:itemId\/check'\)/);
  assert.match(controller,/translationHumanReviewService\.check\(shop\.shopDomain, jobId, itemId, body, shop\.userId\)/);
  const check=service.slice(service.indexOf('  async check('),service.indexOf('  private async validateValue'));
  assert.match(check,/this\.findItem\(shopifyDomain, jobId, itemId\)/);
  assert.match(check,/this\.validateValue/);
  assert.doesNotMatch(check,/update|publish|provider/);
  assert.match(service,/const validation = await this\.validateValue\(shopifyDomain, item, approvedValue, body\.glossaryExceptions, reviewerId\)/);
  assert.match(proxy,/authorization/);
  assert.match(proxy,/\/check/);
  assert.match(app,/standardCheck\.value===editor\.value/);
  assert.match(app,/approvedValue:editor\.value/);
  assert.match(app,/Controlla testo attuale/);
});
test('12Q developer JSON can be copied without mutation or a browser alert',()=>{
  const app=read('app/routes/app._index.tsx');
  const copy=app.slice(app.indexOf('  const copyDebugJson'),app.indexOf('  const singleGid'));
  assert.match(copy,/JSON\.stringify\(lastResult,null,2\)/);
  assert.match(copy,/navigator\.clipboard\.writeText\(json\)/);
  assert.match(copy,/document\.execCommand\("copy"\)/);
  assert.match(copy,/Ctrl\+C/);
  assert.doesNotMatch(copy,/alert\(|confirm\(|fetch\(/);
  assert.match(app,/Copia JSON/);
});

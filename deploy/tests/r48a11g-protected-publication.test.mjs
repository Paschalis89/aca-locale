import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strictJobBlock, strictItemBlock } from '../../backend/src/translation-publication/strict-publication-guard.ts';
import { publishMissingTranslation } from '../../app/lib/strict-shopify-publication.ts';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');

const epoch = new Date('2026-12-16T19:00:00Z');
const now = new Date('2026-12-16T19:01:00Z');
const itemFixture = () => ({
 id:'item',jobId:'job',provider:'DEEPL',status:'APPROVED',sourceDigest:'digest',sourceValue:'Ciao',
 translatedValue:'Hello',approvedValue:'Hello',approvedAt:now,humanReviewedAt:null,publishedAt:null,
 validationPassed:true,validationErrors:0,validationWarnings:0,aiReviewedAt:null,aiReviewPassed:null,aiReviewScore:null,
 approvalDecision:{shopId:'shop',jobId:'job',itemId:'item',decision:'APPROVED',reason:'STRICT_VALIDATION_PASSED',sourceDigest:'digest',createdAt:now},
 field:{key:'title',type:'TEXT',sourceLocale:'it',sourceDigest:'digest',sourceValue:'Ciao',deletedAt:null,
  resource:{shopId:'shop',resourceType:'ARTICLE',deletedAt:null},states:[{targetLocale:'en',status:'MISSING'}]},
 job:{id:'job',shopId:'shop',origin:'MANUAL',automationKey:'DEEPL_SCAN:run',provider:'DEEPL',status:'COMPLETED',createdAt:now,sourceLocale:'it',targetLocale:'en',
  shop:{status:'ACTIVE',sourceLocale:'it',settings:{requireHumanReview:false,autoTranslate:false,autoPublish:false,enableAiReview:false},
   automationPolicy:{enabled:true,mode:'DEEPL',scope:'SELECTED',resourceTypes:['ARTICLE'],autoApprove:true,autoApproveStrict:true,autoPublish:true,approvalEnabledAt:epoch,publicationEnabledAt:epoch,targetLocale:'en'}}}
});
test('11G only admits fresh 11F approvals with missing targets and safe local snapshot',()=>{
 assert.equal(strictItemBlock(itemFixture()),null);
 for(const mutate of [
  i=>i.job.createdAt=new Date(epoch.getTime()-1),
  i=>i.approvalDecision.createdAt=new Date(epoch.getTime()-1),
  i=>i.job.automationKey=null, i=>i.job.origin='SHOPIFY_CHANGE',
  i=>i.job.provider='OPENAI', i=>i.provider='OPENAI',
  i=>i.job.shop.status='UNINSTALLED',
  i=>i.job.shop.settings.requireHumanReview=true,
  i=>i.job.shop.settings.autoPublish=true,
  i=>i.job.shop.settings.autoTranslate=true,
  i=>i.job.shop.automationPolicy.enabled=false,
  i=>i.job.shop.automationPolicy.autoPublish=false,
  i=>i.job.shop.automationPolicy.autoApprove=false,
  i=>i.job.shop.automationPolicy.autoApproveStrict=false,
  i=>i.job.shop.automationPolicy.publicationEnabledAt=null,
  i=>i.job.shop.automationPolicy.scope='ALL',
  i=>i.job.shop.automationPolicy.resourceTypes=['PAGE'],
  i=>i.approvalDecision=null,
  i=>i.approvalDecision.sourceDigest='old',
  i=>i.approvalDecision.shopId='other',
  i=>i.humanReviewedAt=now, i=>i.publishedAt=now,
  i=>i.status='VALIDATED',i=>i.validationWarnings=1,i=>i.validationErrors=1,
  i=>i.validationPassed=false,i=>i.approvedValue='Edited',
  i=>i.field.sourceDigest='new',i=>i.field.sourceValue='new',
  i=>i.field.deletedAt=now,i=>i.field.resource.deletedAt=now,
  i=>i.field.resource.shopId='other',i=>i.field.type='URI',i=>i.field.key='handle',
  i=>i.field.states[0].status='OUTDATED',i=>i.field.states[0].status='TRANSLATED',
  i=>i.job.shop.settings.enableAiReview=true,
 ]) { const i=itemFixture(); mutate(i); assert.ok(strictItemBlock(i), String(mutate)); }
});
test('11G epoch is independently required and blocks legacy jobs',()=>{
 const i=itemFixture(); i.job.createdAt=new Date(epoch.getTime()-1);
 assert.equal(strictJobBlock(i.job),'JOB_PREDATES_OPT_IN');
 i.job.shop.automationPolicy.autoPublish=false;
 assert.equal(strictJobBlock(i.job),'PUBLICATION_NOT_OPTED_IN');
});
const payload={resourceId:'gid://shopify/Article/1',resourceType:'ARTICLE',key:'title',sourceLocale:'it',targetLocale:'en',sourceDigest:'digest',value:'Hello'};
const exact={key:'title',locale:'en',value:'Hello',outdated:false,market:null};
const remote=(translations=[],digest='digest')=>({data:{translatableResource:{resourceId:payload.resourceId,translatableContent:[{key:'title',locale:'it',digest,value:'Ciao'}],translations}}});
const ack=(translations=[exact],userErrors=[])=>({data:{translationsRegister:{translations,userErrors}}});
function fixture(overrides={}) {
 let writes=0,authorizations=0;
 const options={authorize:async()=>{ authorizations++;return {allowed:true,payload}; },read:async()=>remote(),
  register:async p=>{writes++; assert.deepEqual(p,payload); return ack();},reconcileOnly:false,...overrides};
 return {run:()=>publishMissingTranslation(options),writes:()=>writes,authorizations:()=>authorizations};
}
test('11G writes only with two successful live authorizations and exact acknowledgement',async()=>{
 const f=fixture();assert.deepEqual(await f.run(),{outcome:'PUBLISHED',reason:'SHOPIFY_CONFIRMED'});
 assert.equal(f.writes(),1);assert.equal(f.authorizations(),2);
});
test('11G preserves any already existing target, including equal, outdated, empty or market-scoped',async()=>{
 for(const t of [exact,{...exact,value:'External'},{...exact,outdated:true},{...exact,value:''},{...exact,market:{id:'m'}}]){
  const f=fixture({read:async()=>remote([t])});assert.equal((await f.run()).reason,'TARGET_ALREADY_EXISTS');assert.equal(f.writes(),0);
 }
});
test('11G stale source or malformed Shopify read never writes',async()=>{
 for (const data of [remote([], 'changed'),{errors:[{}]}, {data:{translatableResource:{resourceId:payload.resourceId,translatableContent:[],translations:null}}}]) {
  const f=fixture({read:async()=>data});assert.notEqual((await f.run()).outcome,'PUBLISHED');assert.equal(f.writes(),0);
 }
});
test('11G stop or changed snapshot before mutation blocks the write',async()=>{
 for(const live of [{allowed:false,reason:'PUBLICATION_NOT_OPTED_IN'},{allowed:true,payload:{...payload,value:'Different'}}]){
  let count=0;const f=fixture({authorize:async()=>++count===1?{allowed:true,payload}:live});
  assert.equal((await f.run()).outcome,'SKIPPED');assert.equal(f.writes(),0);
 }
});
test('11G read failure can be retried but no write has been issued',async()=>{
 const f=fixture({read:async()=>{throw new Error('network');}});assert.equal((await f.run()).outcome,'READ_FAILED');assert.equal(f.writes(),0);
});
test('11G mutation failure or incomplete acknowledgement is not success',async()=>{
 for(const written of [{errors:[{}]},ack([]),ack([{...exact,value:'wrong'}]),ack([exact],[{message:'no'}])]){
  const f=fixture({register:async()=>written});assert.notEqual((await f.run()).outcome,'PUBLISHED');
 }
 const f=fixture({register:async()=>{throw new Error('timeout');}});assert.equal((await f.run()).outcome,'UNCERTAIN');
});
test('11G uncertain write reconciliation is read-only and requires exact current target',async()=>{
 for(const [translations,expected] of [[[exact],'RECONCILED'],[[],'UNCERTAIN'],[[{...exact,value:'External'}],'UNCERTAIN'],[[{...exact,outdated:true}],'UNCERTAIN']]){
  const f=fixture({reconcileOnly:true,read:async()=>remote(translations)});assert.equal((await f.run()).outcome,expected);assert.equal(f.writes(),0);
 }
});
test('11G migration is additive, opt-in and uniquely claims item; historic migrations intact',()=>{
 const sql=read('backend/prisma/migrations/20261216190000_automation_publication_optin/migration.sql');
 assert.match(sql,/NOT "autoPublish" AND "publicationEnabledAt" IS NULL/);
 assert.match(sql,/"publicationEnabledAt" >= "approvalEnabledAt"/);
 assert.match(sql,/UNIQUE INDEX "AutomationPublicationDecision_itemId_key"/);
 assert.match(sql,/"attempts" BETWEEN 0 AND 4/);
 assert.doesNotMatch(sql,/UPDATE "TranslationJobItem"|DELETE FROM/);
});
test('11G orchestration is claim-bound and no ambiguous result can trigger another mutation',()=>{
 const backend=read('backend/src/translation-publication/strict-translation-publication.service.ts');
 assert.match(backend,/if \(item.publicationDecision\)/);
 assert.match(backend,/claim.attemptToken !== identity.attemptToken/);
 assert.match(backend,/claim.valueDigest !== valueDigest/);
 assert.match(backend,/writeAuthorizedAt: null/);
 assert.match(backend,/!claim.writeAuthorizedAt/);
 assert.match(backend,/deeplJobId: item.jobId/);
 assert.match(backend,/url !== 'http:\/\/web:3000'/);
 assert.match(backend,/result.outcome !== 'READ_FAILED'/);
 assert.match(backend,/callGateway\(identity, url, secret, true\)/);
 assert.match(backend,/tx.translationState.upsert/);
 assert.match(backend,/tx.automationPublicationDecision.update/);
 assert.match(backend,/REMOTE_CONFIRMED_LOCAL_CONFLICT/);
 assert.match(read('backend/src/translation-publication/automatic-translation-publication.service.ts'),/job.automationKey\?\.startsWith\('DEEPL_SCAN:'\)/);
 const route=read('app/routes/internal.shopify.strict-publish.ts');
 for(const s of ['timingSafeEqual','unauthenticated.admin','strict-publication/authorize','translatableContentDigest:p.sourceDigest']) assert.ok(route.includes(s),s);
});
test('11G independent consent, immediate stop and tenant-scoped audit are server controlled',()=>{
 const s=read('backend/src/translation-jobs/automation-policy.service.ts');
 for(const t of ['11G_PUBLICATION_SAVE_WHILE_STOPPED','11G_PUBLICATION_REVIEW_GUARD','11G_PUBLICATION_ACTIVE_WORK','11G_PUBLICATION_DISARM_BEFORE_SCOPE_CHANGE','publicationEnabledAt:null','enabled:false, autoPublish:false','isolationLevel: \'Serializable\''])assert.ok(s.includes(t),t);
 assert.match(s,/where: \{ shopId: await this.shopId\(domain\) \}/);
 const c=read('backend/src/translation-jobs/translation-jobs.controller.ts');
 assert.match(c,/@Post\('automation\/publications\/stop'\)/);
 assert.match(c,/@Get\('automation\/publications'\)/);
 const ui=read('app/routes/app._index.tsx');
 assert.match(ui,/Pubblicazione automatica protetta \(11G\)/);
 assert.match(ui,/Registro pubblicazioni automatiche \(11G\)/);
 assert.match(ui,/Arresta pubblicazione e scheduler/);
 assert.match(ui,/setAutomationAutoPublish\(saved.autoPublish === true\)/);
});

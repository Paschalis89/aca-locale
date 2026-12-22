import {randomUUID} from 'node:crypto';
import {describe,expect,it,vi} from 'vitest';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../src/generated/prisma/client.js';
import {ThemeAutomationService} from '../src/translation-jobs/theme-automation.service.js';
import {ThemeTranslationDraftsService} from '../src/translation-jobs/theme-translation-drafts.service.js';
import {AutomationPolicyService} from '../src/translation-jobs/automation-policy.service.js';

const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13C: real PostgreSQL theme automation admission',()=>{
 it('requires explicit consent, shares budget across runs, deduplicates, reviews only and links history',async()=>{
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:4})});
  const domain='qa-'+randomUUID()+'.myshopify.com';
  const themeId='123';
  const resourceGid='gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=123';
  const c=(key:string,characters=400)=>({resourceGid,key,digest:'digest-'+key,characters});
  const translate=vi.fn(async()=>({text:'English text',provider:'DEEPL',billedCharacters:400}));
  const svc=new ThemeAutomationService(db as never,{} as never,{getProvider:()=>({translate})} as never,
    {validate:()=>({passed:true,issues:[]})} as never,{resolveRulesForText:async()=>[]} as never,new ThemeTranslationDraftsService(db as never));
  const gateway=vi.spyOn(svc as any,'gateway').mockImplementation(async(_domain:any,_id:any,intent:any,input:any)=>{
    if(intent==='identity')return {themeId};
    return {field:{key:input.key,digest:input.digest,sourceValue:'a'.repeat(400),contentType:'TEXT'}};
  });
  const policy=new AutomationPolicyService(db as never,{} as never,{} as never,{} as never,svc);
  try{
    const shop=await db.shop.create({data:{shopifyDomain:domain,sourceLocale:'it'}});
    const config={scope:'SELECTED',resourceTypes:[],mode:'DEEPL',targetLocale:'en',intervalHours:6,autoApprove:false,autoApproveStrict:true,autoPublish:false,deeplDailyCharacterLimit:1200,deeplPerRunCharacterLimit:500,themeAutomationThemeId:themeId,enabled:false};
    await expect(policy.save(domain,{...config,enabled:true})).rejects.toThrow();
    await expect(policy.save(domain,{...config,autoPublish:true})).rejects.toThrow();
    await policy.save(domain,config);
    await policy.save(domain,{...config,enabled:true});
    const lease=new Date(Date.now()+20*60000);
    await db.automationPolicy.update({where:{shopId:shop.id},data:{lockedUntil:lease}});
    const run=await db.automationRun.create({data:{shopId:shop.id,reason:'SCHEDULED',resourceTypes:[],targetLocale:'en',themeId}});
    const scan={themeId,resources:1,missing:2,outdated:0,excluded:0,unknown:0,candidates:[c('title'),c('body')]};
    await svc.translate(domain,shop.id,run.id,themeId,lease,scan);
    expect(translate).toHaveBeenCalledTimes(1);
    const draft=await db.themeTranslationDraft.findFirstOrThrow({where:{shopId:shop.id}});
    expect(draft.status).toBe('NEEDS_REVIEW');
    expect(draft.selectedFields).toMatchObject([{key:'title',creationOrigin:'AUTOMATIC',itemStatus:'NEEDS_REVIEW',automationRunId:run.id}]);
    expect(await db.themeAutomationAttempt.count({where:{shopId:shop.id}})).toBe(1);
    await svc.translate(domain,shop.id,run.id,themeId,lease,scan);
    expect(translate).toHaveBeenCalledTimes(1);
    // A second run consumes remaining daily budget; a third cannot admit 400 more.
    const run2=await db.automationRun.create({data:{shopId:shop.id,reason:'SCHEDULED',resourceTypes:[],targetLocale:'en',themeId}});
    await svc.translate(domain,shop.id,run2.id,themeId,lease,scan);
    expect(translate).toHaveBeenCalledTimes(2);
    const resource=await db.translationResource.create({data:{shopId:shop.id,resourceType:'ARTICLE',shopifyResourceId:'gid://shopify/Article/99'}});
    const field=await db.translationField.create({data:{resourceId:resource.id,key:'title',type:'TEXT',sourceLocale:'it',sourceValue:'b'.repeat(200),sourceDigest:'qa'}});
    await db.translationJob.create({data:{shopId:shop.id,sourceLocale:'it',targetLocale:'en',origin:'MANUAL',status:'COMPLETED',totalItems:1,automationKey:'DEEPL_SCAN:'+randomUUID(),
      items:{create:{fieldId:field.id,status:'PUBLISHED',sourceDigest:'qa',sourceValue:'b'.repeat(200)}}}});
    const run3=await db.automationRun.create({data:{shopId:shop.id,reason:'SCHEDULED',resourceTypes:[],targetLocale:'en',themeId}});
    await svc.translate(domain,shop.id,run3.id,themeId,lease,{...scan,candidates:[c('other')]});
    expect(translate).toHaveBeenCalledTimes(2);
    // A reserved interrupted attempt remains charged and is never replayed.
    await db.automationPolicy.update({where:{shopId:shop.id},data:{deeplDailyCharacterLimit:2000}});
    const reserved=await (svc as any).reserve(shop.id,run3.id,themeId,lease,c('recovery'),{key:'recovery',digest:'digest-recovery',sourceValue:'a'.repeat(400),contentType:'TEXT'});
    expect(reserved.status).toBe('RESERVED');
    await db.automationRun.update({where:{id:run3.id},data:{status:'FAILED'}});
    await svc.recoverExpired();
    const recovered=await db.themeAutomationAttempt.findUniqueOrThrow({where:{id:reserved.id}});
    expect(recovered.status).toBe('UNKNOWN');
    expect((await db.themeTranslationDraft.findUniqueOrThrow({where:{id:draft.id}})).status).toBe('PARTIAL_REVIEW');
    await db.automationPolicy.update({where:{shopId:shop.id},data:{enabled:false}});
    const calls=gateway.mock.calls.length;
    await svc.translate(domain,shop.id,run3.id,themeId,lease,scan);
    expect(gateway.mock.calls.length).toBe(calls);
    await db.automationRun.update({where:{id:run.id},data:{status:'SUCCESS'}});
    const h=await policy.runHistory(domain,{search:draft.id,status:'SUCCESS'});
    expect(h.items).toHaveLength(1);expect(h.items[0].themeAttempts).toMatchObject([{draftId:draft.id,status:'NEEDS_REVIEW',characters:400}]);
  }finally{await db.shop.deleteMany({where:{shopifyDomain:domain}});await db.$disconnect();}
 },30000);
});

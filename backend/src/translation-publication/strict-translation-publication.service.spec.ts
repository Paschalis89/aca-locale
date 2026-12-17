import { afterEach, describe, expect, it, vi } from 'vitest';
import { StrictTranslationPublicationService } from './strict-translation-publication.service.js';
const epoch = new Date('2026-12-16T19:00:00Z');
const now = new Date('2026-12-16T19:01:00Z');
const domain = 'shop.myshopify.com';
function fixture() {
  const policy = { enabled:true, mode:'DEEPL', scope:'SELECTED', resourceTypes:['ARTICLE'], autoApprove:true,
    autoApproveStrict:true, autoPublish:true, approvalEnabledAt:epoch, publicationEnabledAt:epoch, targetLocale:'en' };
  const shop = { status:'ACTIVE', sourceLocale:'it', settings:{requireHumanReview:false,autoTranslate:false,autoPublish:false,enableAiReview:false}, automationPolicy:policy };
  const job = { id:'job',shopId:'shop',origin:'MANUAL',automationKey:'DEEPL_SCAN:run',provider:'DEEPL',status:'COMPLETED',createdAt:now,sourceLocale:'it',targetLocale:'en',shop,items:[{id:'item'}] };
  const item: any = { id:'item',jobId:'job',fieldId:'field',provider:'DEEPL',status:'APPROVED',sourceDigest:'digest',sourceValue:'Ciao',translatedValue:'Hello',approvedValue:'Hello',approvedAt:now,humanReviewedAt:null,publishedAt:null,
    validationPassed:true,validationErrors:0,validationWarnings:0,aiReviewedAt:null,aiReviewPassed:null,aiReviewScore:null,
    approvalDecision:{shopId:'shop',jobId:'job',itemId:'item',decision:'APPROVED',reason:'STRICT_VALIDATION_PASSED',sourceDigest:'digest',createdAt:now},
    field:{key:'title',type:'TEXT',sourceLocale:'it',sourceDigest:'digest',sourceValue:'Ciao',deletedAt:null,resource:{shopId:'shop',resourceType:'ARTICLE',deletedAt:null},states:[{targetLocale:'en',status:'MISSING'}]},
    job, publicationDecision:null };
  const audit = {
    create:vi.fn(async ({data}:any)=>{ item.publicationDecision={...data,attempts:0,writeAuthorizedAt:null}; return item.publicationDecision; }),
    updateMany:vi.fn(async ({data}:any)=>{ if(data.writeAuthorizedAt && item.publicationDecision.writeAuthorizedAt) return {count:0}; if(data.attempts) item.publicationDecision.attempts+=data.attempts.increment; else Object.assign(item.publicationDecision,data); return {count:1}; }),
    findUnique:vi.fn(async()=>item.publicationDecision),
    update:vi.fn(async ({data}:any)=>{Object.assign(item.publicationDecision,data);return item.publicationDecision;}),
  };
  const prisma: any = {
    translationJob:{findFirst:vi.fn(async()=>job)},
    translationJobItem:{findFirst:vi.fn(async()=>item),updateMany:vi.fn(async()=>({count:1}))},
    automationRun:{findFirst:vi.fn(async()=>({id:'run'}))},
    automationPublicationDecision:audit,translationState:{upsert:vi.fn(async()=>({}))},
  };
  prisma.$transaction=vi.fn(async(fn:any)=>fn(prisma));
  const publication = {prepare:vi.fn(async()=>({resourceId:'gid://shopify/Article/1',resourceType:'ARTICLE',key:'title',sourceLocale:'it',targetLocale:'en',sourceDigest:'digest',value:'Hello',alreadyPublished:false}))};
  const config={get:vi.fn((key:string)=>key==='ACA_LOCALE_WEB_INTERNAL_URL'?'http://web:3000':'secret')};
  const glossary={resolveRulesForText:vi.fn(async()=>[])};
  const validator={validate:vi.fn(()=>({passed:true,errorCount:0,warningCount:0}))};
  const service=new StrictTranslationPublicationService(prisma,config as any,publication as any,glossary as any,validator as any);
  const fetchMock=vi.fn(async (_url:string,opts:any)=>{
    const identity=JSON.parse(opts.body);
    if(!identity.reconcileOnly) await service.authorize(identity,true);
    return Response.json({outcome:'PUBLISHED',reason:'SHOPIFY_CONFIRMED'});
  });
  vi.stubGlobal('fetch',fetchMock);
  return {validator,glossary,service,prisma,item,job,policy,audit,fetchMock,publication};
}
afterEach(()=>vi.unstubAllGlobals());
describe('11G strict publication orchestration',()=>{
  it('creates durable claim, confirms only remote success, and skips duplicate delivery',async()=>{
    const f=fixture();
    expect(await f.service.publishEligibleItems(domain,'job')).toMatchObject({publishedItems:1,failedItems:0});
    expect(f.audit.create).toHaveBeenCalledOnce();
    expect(f.prisma.translationJobItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'PUBLISHED'})}));
    expect(f.prisma.translationState.upsert).toHaveBeenCalledOnce();
    expect(f.item.publicationDecision.decision).toBe('PUBLISHED');
    expect(f.fetchMock).toHaveBeenCalledOnce();
    await f.service.publishEligibleItems(domain,'job');
    expect(f.fetchMock).toHaveBeenCalledOnce();
  });
  it('does not send requests for old approvals, human review, or disabled policy',async()=>{
    for(const mutate of ([(f:ReturnType<typeof fixture>)=>{f.job.createdAt=new Date(epoch.getTime()-1);},(f:ReturnType<typeof fixture>)=>{f.job.shop.settings.requireHumanReview=true;},(f:ReturnType<typeof fixture>)=>{f.policy.autoPublish=false;}] as Array<(f:ReturnType<typeof fixture>)=>void>)){
      const f=fixture();mutate(f);
      expect((await f.service.publishEligibleItems(domain,'job')).attempted).toBe(false);
      expect(f.fetchMock).not.toHaveBeenCalled();
    }
  });
  it('records skipped fields and does not replay a stale in-progress claim',async()=>{
    const f=fixture();f.item.field.states[0].status='OUTDATED';
    expect(await f.service.publishEligibleItems(domain,'job')).toMatchObject({blockedItems:1,publishedItems:0});
    expect(f.item.publicationDecision).toMatchObject({decision:'SKIPPED',reason:'TARGET_NOT_MISSING',attempts:0});
    f.item.publicationDecision.decision='IN_PROGRESS';f.item.field.states[0].status='MISSING';
    await f.service.publishEligibleItems(domain,'job');
    expect(f.fetchMock).not.toHaveBeenCalled();
  });
  it('does one read-only reconciliation after an ambiguous response, never a new write',async()=>{
    const f=fixture();
    f.fetchMock.mockImplementationOnce(async (_url,opts)=>{await f.service.authorize(JSON.parse(opts.body),true);return Response.json({outcome:'UNCERTAIN',reason:'SHOPIFY_WRITE_UNCONFIRMED'});});
    f.fetchMock.mockResolvedValueOnce(Response.json({outcome:'RECONCILED',reason:'SHOPIFY_VALUE_CONFIRMED'}));
    expect(await f.service.publishEligibleItems(domain,'job')).toMatchObject({alreadyPublishedItems:1});
    expect(f.fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(f.fetchMock.mock.calls[0][1].body).reconcileOnly).toBe(false);
    expect(JSON.parse(f.fetchMock.mock.calls[1][1].body).reconcileOnly).toBe(true);
    expect(f.item.publicationDecision.decision).toBe('RECONCILED');
  });
  it('does not confirm when reconciliation fails; no mutation replay',async()=>{
    const f=fixture();
    f.fetchMock.mockImplementation(async()=>Response.json({outcome:'UNCERTAIN',reason:'SHOPIFY_WRITE_UNCONFIRMED'}));
    expect(await f.service.publishEligibleItems(domain,'job')).toMatchObject({failedItems:1});
    expect(f.fetchMock).toHaveBeenCalledTimes(2);
    expect(f.prisma.translationJobItem.updateMany).not.toHaveBeenCalled();
    expect(f.item.publicationDecision).toMatchObject({decision:'FAILED',reason:'UNCERTAIN_NO_CONFIRMATION'});
  });
  it('blocks changed or revoked claims before the gateway write',async()=>{
    const f=fixture();f.audit.create.mockImplementationOnce(async ({data}:any)=>{
      f.item.publicationDecision={...data,attempts:0,writeAuthorizedAt:null};f.policy.autoPublish=false;return f.item.publicationDecision;
    });
    await f.service.publishEligibleItems(domain,'job');
    expect(f.fetchMock).not.toHaveBeenCalled();
    expect(f.item.publicationDecision.decision).toBe('SKIPPED');
    expect((await f.service.authorize({shopifyDomain:domain,jobId:'job',itemId:'item',attemptToken:'wrong'})).allowed).toBe(false);
  });
  it('blocks a write if current glossary revalidation fails',async()=>{
    const f=fixture();
    f.validator.validate.mockReturnValueOnce({passed:true,errorCount:0,warningCount:0}).mockReturnValue({passed:false,errorCount:1,warningCount:0});
    f.fetchMock.mockImplementationOnce(async (_url,opts)=>{
      expect(await f.service.authorize(JSON.parse(opts.body),true)).toMatchObject({allowed:false,reason:'GLOSSARY_REVALIDATION_BLOCKED'});
      return Response.json({outcome:'SKIPPED',reason:'GLOSSARY_REVALIDATION_BLOCKED'});
    });
    await f.service.publishEligibleItems(domain,'job');
    expect(f.item.publicationDecision.writeAuthorizedAt).toBeNull();
    expect(f.item.publicationDecision).toMatchObject({decision:'SKIPPED',reason:'GLOSSARY_REVALIDATION_BLOCKED'});
    expect(f.fetchMock).toHaveBeenCalledTimes(1);
  });
  it('issues at most one write permit for the same claim',async()=>{
    const f=fixture();
    f.fetchMock.mockImplementationOnce(async (_url,opts)=>{
      const identity=JSON.parse(opts.body);
      expect((await f.service.authorize(identity,true)).allowed).toBe(true);
      expect(await f.service.authorize(identity,true)).toMatchObject({allowed:false,reason:'WRITE_PERMIT_DENIED'});
      return Response.json({outcome:'PUBLISHED',reason:'SHOPIFY_CONFIRMED'});
    });
    expect(await f.service.publishEligibleItems(domain,'job')).toMatchObject({publishedItems:1});
  });
  it('does not confirm a changed local snapshot after remote success',async()=>{
    const f=fixture();f.prisma.translationJobItem.updateMany.mockResolvedValue({count:0});
    expect(await f.service.publishEligibleItems(domain,'job')).toMatchObject({failedItems:1});
    expect(f.prisma.translationState.upsert).not.toHaveBeenCalled();
    expect(f.item.publicationDecision).toMatchObject({decision:'FAILED',reason:'REMOTE_CONFIRMED_LOCAL_CONFLICT'});
  });
});

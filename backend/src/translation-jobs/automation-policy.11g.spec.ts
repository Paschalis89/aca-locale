import { describe, expect, it, vi } from 'vitest';
import { AutomationPolicyService } from './automation-policy.service.js';
const domain='shop.myshopify.com';
const epoch=new Date('2026-12-16T18:00:00Z');
const body={mode:'DEEPL',enabled:false,autoApprove:true,autoApproveStrict:true,autoPublish:true,scope:'SELECTED',resourceTypes:['ARTICLE'],targetLocale:'en',intervalHours:24,deeplDailyCharacterLimit:1000,deeplPerRunCharacterLimit:500};
function fixture(overrides:Record<string,unknown>={}) {
  const previous={...body,autoPublish:false,approvalEnabledAt:epoch,publicationEnabledAt:null,lockedUntil:null,nextRunAt:null,...overrides};
  const settings={requireHumanReview:false,autoTranslate:false,autoPublish:false};
  const policy={findUnique:vi.fn(async()=>previous),upsert:vi.fn(async ({update}:any)=>update),updateMany:vi.fn(async()=>({count:1}))};
  const prisma:any={shop:{findUnique:vi.fn(async()=>({id:'shop',status:'ACTIVE',settings}))},automationPolicy:policy,
    translationJob:{count:vi.fn(async()=>0)},automationRun:{count:vi.fn(async()=>0)}};
  prisma.$transaction=vi.fn(async(fn:any)=>fn(prisma));
  return {service:new AutomationPolicyService(prisma,{} as any,{} as any,{} as any),prisma,policy,settings,previous};
}
describe('11G explicit publication policy',()=>{
  it('arms separately while stopped and stores independent epoch', async()=>{
    const f=fixture();
    const result=await f.service.save(domain,body);
    expect(result).toMatchObject({autoPublish:true,enabled:false,publicationEnabledAt:expect.any(Date)});
    expect(f.policy.upsert).toHaveBeenCalledWith(expect.objectContaining({where:{shopId:'shop'}}));
  });
  it('rejects first-time publication save with enabled scheduler',async()=>{
    const f=fixture();
    await expect(f.service.save(domain,{...body,enabled:true})).rejects.toThrow('11G_PUBLICATION_SAVE_WHILE_STOPPED');
    expect(f.policy.upsert).not.toHaveBeenCalled();
  });
  it('requires selected scope, strict approval and review guard',async()=>{
    const f=fixture();
    await expect(f.service.save(domain,{...body,scope:'ALL'})).rejects.toThrow('11G_PUBLICATION_REQUIRES_SELECTED_STRICT_DEEPL');
    f.settings.requireHumanReview=true;
    await expect(f.service.save(domain,body)).rejects.toThrow('11G_PUBLICATION_REVIEW_GUARD');
    expect(f.policy.upsert).not.toHaveBeenCalled();
  });
  it('rejects while active work exists',async()=>{
    const f=fixture();f.prisma.translationJob.count.mockResolvedValue(1);
    await expect(f.service.save(domain,body)).rejects.toThrow('11G_PUBLICATION_ACTIVE_WORK');
  });
  it('separate scheduler save preserves consent; stopping clears it',async()=>{
    const f=fixture({autoPublish:true,publicationEnabledAt:epoch});
    expect(await f.service.save(domain,{...body,enabled:true})).toMatchObject({autoPublish:true,enabled:true,publicationEnabledAt:epoch});
    const stopped=fixture({autoPublish:true,publicationEnabledAt:epoch,enabled:true});
    expect(await stopped.service.save(domain,body)).toMatchObject({autoPublish:false,enabled:false,publicationEnabledAt:null,nextRunAt:null});
  });
  it('cannot change scope while armed and stop endpoint only switches safety flags',async()=>{
    const f=fixture({autoPublish:true,publicationEnabledAt:epoch});
    await expect(f.service.save(domain,{...body,resourceTypes:['PAGE']})).rejects.toThrow('11G_PUBLICATION_DISARM_BEFORE_SCOPE_CHANGE');
    await f.service.stopPublication(domain);
    expect(f.policy.updateMany).toHaveBeenCalledWith({where:{shopId:'shop'},data:{enabled:false,autoPublish:false,publicationEnabledAt:null,nextRunAt:null}});
  });
});

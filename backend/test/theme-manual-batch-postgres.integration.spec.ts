import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { ThemeManualBatchService } from '../src/translation-jobs/theme-manual-batch.service.js';
import { DeepLRateLimitError } from '../src/translation-engine/deepl-translation.service.js';

const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
const redis=process.env.ACA_BATCH_TEST_REDIS_URL;
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until<T>(read:()=>Promise<T>,predicate:(x:T)=>boolean){
  for(let i=0;i<200;i++){const value=await read();if(predicate(value))return value;await delay(100);}
  throw new Error('Timed out waiting for durable batch state');
}
describe.skipIf(!url||!redis)('13C.5.2 manual theme batch on real PostgreSQL and BullMQ',()=>{
  it('pauses safely, resumes only pending fields, makes one paid call per saved field, and reconciles uncertain attempts',async()=>{
    const db=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:5})});
    const domain='qa-'+randomUUID()+'.myshopify.com';
    const prefix='qa-13c52-'+randomUUID();
    let service:ThemeManualBatchService|undefined;
    let releaseFirst:()=>void=()=>{};
    try{
      const shop=await db.shop.create({data:{shopifyDomain:domain,sourceLocale:'it'}});
      const gid='gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=123';
      const plan=['a','b','c'].map(key=>({key,digest:'digest-'+key}));
      const created=await db.themeTranslationDraft.create({data:{shopId:shop.id,themeId:'123',resourceGid:gid,resourceType:'ONLINE_STORE_THEME_JSON_TEMPLATE',sourceLocale:'it',targetLocale:'en',selectedFields:[{key:'old',digest:'old',itemStatus:'PUBLISHED',translatedValue:'Old'},...plan]}});
      const firstGate=new Promise<void>(r=>{releaseFirst=r;});
      let providerMode='pause';
      const translate=vi.fn(async(input:any)=>{
        if(providerMode==='pause'&&input.fieldKey==='a')await firstGate;
        if(providerMode==='rate')throw new DeepLRateLimitError();
        if(providerMode==='unknown')throw new Error('DeepL request timed out.');
        return {text:'English '+input.fieldKey,provider:'DEEPL',billedCharacters:6};
      });
      const ai={run:vi.fn(async()=>null)};
      const validator={validate:vi.fn(()=>({passed:true,issues:[]}))};
      const config={get:(key:string)=>key==='REDIS_URL'?redis:key==='TRANSLATION_QUEUE_PREFIX'?prefix:undefined};
      service=new ThemeManualBatchService(db as never,config as never,{} as never,{resolveRulesForText:async()=>[]} as never,{getProvider:()=>({translate})} as never,validator as never,ai as never);
      const svc=service as any;
      vi.spyOn(svc,'verified').mockImplementation(async(_domain:any,_draft:any,keys:any)=>keys.map((f:any)=>({...f,sourceValue:'Testo '+f.key,contentType:'TEXT'})));
      const quota=vi.spyOn(svc,'quota').mockResolvedValue({used:0,limit:1000,remaining:1000});
      await service.onModuleInit();
      const quote=await service.preview(domain,created.id,plan);
      expect(quote).toMatchObject({total:3,allowed:true});expect(translate).not.toHaveBeenCalled();
      const request={plan,confirm:true,maxEstimatedCharacters:100};
      const results=await Promise.allSettled([service.start(domain,created.id,request),service.start(domain,created.id,request)]);
      expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
      const batch=await until(()=>db.themeManualBatch.findUnique({where:{draftId:created.id}}),x=>x?.phase==='TRANSLATION');
      expect(await service.pause(domain,created.id,batch!.id)).toEqual({changed:true});
      releaseFirst();
      const paused=await until(()=>db.themeManualBatch.findUnique({where:{draftId:created.id}}),x=>x?.state==='PAUSED');
      expect(paused).toMatchObject({completed:1,total:3});
      expect(translate).toHaveBeenCalledTimes(1);expect(ai.run).toHaveBeenCalledTimes(1);
      const after=await db.themeTranslationDraft.findUniqueOrThrow({where:{id:created.id}});
      expect(after.selectedFields).toMatchObject([{key:'old',itemStatus:'PUBLISHED'},{key:'a',itemStatus:'NEEDS_REVIEW'},{key:'b'},{key:'c'}]);
      // Previous plan and duplicate queue delivery cannot replay the first field.
      await expect(service.start(domain,created.id,request)).rejects.toThrow();
      await svc.process(batch!.id);expect(translate).toHaveBeenCalledTimes(1);
      const remaining=plan.slice(1);
      quota.mockResolvedValueOnce({used:999,limit:1000,remaining:1});
      await expect(service.start(domain,created.id,{...request,plan:remaining})).rejects.toThrow();
      expect(translate).toHaveBeenCalledTimes(1);
      providerMode='rate';
      await service.start(domain,created.id,{...request,plan:remaining});
      await until(()=>db.themeManualBatch.findUnique({where:{draftId:created.id}}),x=>x?.state==='BLOCKED');
      expect((await db.themeManualBatch.findUniqueOrThrow({where:{draftId:created.id}})).errorCode).toBe('DEEPL_RATE_LIMIT');
      providerMode='unknown';
      await service.start(domain,created.id,{...request,plan:remaining});
      await until(()=>db.themeManualBatch.findUnique({where:{draftId:created.id}}),x=>x?.state==='UNCERTAIN');
      const interrupted=await db.themeTranslationDraft.findUniqueOrThrow({where:{id:created.id}});
      expect(interrupted.selectedFields).toMatchObject([{key:'old',itemStatus:'PUBLISHED'},{key:'a',itemStatus:'NEEDS_REVIEW'},{key:'b',itemStatus:'FAILED',manualBatchUncertain:true},{key:'c'}]);
      await expect(service.resetUncertain(domain,created.id,{key:'b',digest:'digest-b',confirm:true})).rejects.toThrow();
      providerMode='success';
      await service.start(domain,created.id,{...request,plan:[plan[2]]});
      await until(()=>db.themeManualBatch.findUnique({where:{draftId:created.id}}),x=>x?.state==='COMPLETED');
      expect(translate.mock.calls.map(([i])=>i.fieldKey)).toEqual(['a','b','b','c']);
      expect(ai.run).toHaveBeenCalledTimes(2);
      const done=await db.themeTranslationDraft.findUniqueOrThrow({where:{id:created.id}});
      expect(done.selectedFields).toMatchObject([{key:'old',itemStatus:'PUBLISHED'},{key:'a',itemStatus:'NEEDS_REVIEW'},{key:'b',manualBatchUncertain:true},{key:'c',itemStatus:'NEEDS_REVIEW'}]);
      // Simulate process loss after a recorded paid intent; no automatic translation.
      await db.themeTranslationDraft.update({where:{id:created.id},data:{status:'TRANSLATING'}});
      const recoveryId=randomUUID();
      await db.themeManualBatch.delete({where:{draftId:created.id}});
      await db.themeManualBatch.create({data:{id:recoveryId,draftId:created.id,state:'RUNNING',plan:[{...plan[1],characters:8}],total:1,estimatedCharacters:8,quotaUsed:0n,quotaLimit:1000n,phase:'TRANSLATION',currentKey:'b',updatedAt:new Date(Date.now()-360000)}});
      await svc.recover();await until(()=>db.themeManualBatch.findUnique({where:{id:recoveryId}}),x=>x?.state==='UNCERTAIN');
      expect(translate).toHaveBeenCalledTimes(4);
      expect((await db.themeTranslationDraft.findUniqueOrThrow({where:{id:created.id}})).status).toBe('PARTIAL_REVIEW');
    }finally{
      releaseFirst();
      await service?.onModuleDestroy();
      await db.shop.deleteMany({where:{shopifyDomain:domain}});
      await db.$disconnect();
    }
  },45_000);
});

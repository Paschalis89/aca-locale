import {describe,it,expect,vi} from 'vitest';
import {AutomationPolicyService} from './automation-policy.service.js';

function setup(){
 const policy={findUnique:vi.fn(async()=>null),upsert:vi.fn(async({update}:any)=>update)};
 const runs={count:vi.fn(async()=>12),findMany:vi.fn(async()=>[{id:'run'}])};
 const prisma:any={shop:{findUnique:vi.fn(async()=>({id:'s'}))},automationPolicy:policy,automationRun:runs};
 prisma.$transaction=vi.fn(async(x:any)=>Array.isArray(x)?Promise.all(x):x(prisma));
 return {policy,runs,service:new AutomationPolicyService(prisma,{} as any,{} as any,{} as any)};
}
const valid={scope:'SELECTED',resourceTypes:['ARTICLE'],mode:'DETECT',enabled:false,autoApprove:false,autoPublish:false,autoApproveStrict:true,intervalHours:8,targetLocale:'en'};
describe('13A automation studio',()=>{
 it('permits custom integer recurrence; rejects decimals, zero and excessive hours',async()=>{
   const f=setup();
   for(const hours of [1,8,168])expect(await f.service.save('s',{...valid,intervalHours:hours})).toMatchObject({intervalHours:hours,enabled:false});
   for(const hours of [0,1.5,169,-1,'8'])await expect(f.service.save('s',{...valid,intervalHours:hours})).rejects.toThrow('Invalid interval');
 });
 it('queries terminal history, tenant and date scoped with stable pagination',async()=>{
   const f=setup();
   const out=await f.service.runHistory('s',{page:'2',limit:'25',reason:'SCHEDULED',from:'2026-12-01T00:00:00.000Z',to:'2026-12-22T00:00:00.000Z',search:'job',locale:'en'});
   expect(out).toMatchObject({page:2,limit:25,total:12,pages:1});
   expect(f.runs.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({shopId:'s',status:{in:['SUCCESS','FAILED']},reason:'SCHEDULED',targetLocale:'en',startedAt:{gte:new Date('2026-12-01T00:00:00Z'),lt:new Date('2026-12-22T00:00:00Z')},OR:expect.any(Array)}),skip:25,take:25,orderBy:[{startedAt:'desc'},{id:'desc'}]}));
   expect(f.runs.count).toHaveBeenCalledWith({where:{shopId:'s',status:'RUNNING'}});
 });
 it('rejects invalid filters before querying history',async()=>{
   const f=setup();
   for(const q of [{limit:'101'},{status:'RUNNING'},{reason:'OTHER'},{from:'bad'},{from:'2026-12-22T00:00:00.000Z',to:'2026-12-21T00:00:00.000Z'}])await expect(f.service.runHistory('s',q)).rejects.toThrow();
   expect(f.runs.findMany).not.toHaveBeenCalled();
 });
});

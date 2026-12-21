import {describe,it,expect,vi} from 'vitest';
import {OperationsService} from './operations.service.js';
function setup(){
 const job={id:'j',status:'FAILED',targetLocale:'en',failedItems:1,updatedAt:new Date(),automationNextRetryAt:null};
 const hook={id:'w',status:'FAILED',topic:'PRODUCTS_UPDATE',resourceType:'PRODUCT',attempts:2,updatedAt:new Date()};
 const prisma={shop:{findUnique:vi.fn().mockResolvedValue({id:'s'})},
 translationJob:{count:vi.fn().mockResolvedValueOnce(1).mockResolvedValue(0),findMany:vi.fn().mockResolvedValue([job])},
 translationJobItem:{count:vi.fn().mockResolvedValue(1)},
 translationChangeEvent:{count:vi.fn().mockResolvedValueOnce(1).mockResolvedValue(0),findMany:vi.fn().mockResolvedValue([hook])},
 translationUsageEvent:{groupBy:vi.fn().mockResolvedValue([{provider:'DEEPL',success:true,_count:{_all:3}},{provider:'DEEPL',success:false,_count:{_all:1}}]),findFirst:vi.fn().mockResolvedValueOnce({createdAt:new Date('2026-12-21T12:00:00Z')}).mockResolvedValueOnce({createdAt:new Date('2026-12-21T11:00:00Z')})}};
 return {prisma,job,hook,service:new OperationsService(prisma as any)};
}
describe('operations studio',()=>{
 it('exposes bounded tenant-scoped incident metadata and historical provider recovery',async()=>{
   const {prisma,job,hook,service}=setup();
   const result=await service.snapshot('test.myshopify.com');
   expect(result).toMatchObject({state:'DEGRADED',advisoryOnly:true,errors24h:1,incidents:{jobs:[job],webhooks:[hook]},providers:[{provider:'DEEPL',state:'RECOVERED',successes24h:3,errors24h:1}]});
   expect(prisma.translationJob.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({shopId:'s'}),take:20,select:expect.objectContaining({id:true})}));
   expect(prisma.translationChangeEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({shopId:'s'}),take:20}));
 });
 it('rejects unknown tenant before reading incident records',async()=>{
   const {prisma,service}=setup();prisma.shop.findUnique.mockResolvedValue(null);
   await expect(service.snapshot('unknown.myshopify.com')).rejects.toThrow('Shop is not registered');
   expect(prisma.translationJob.findMany).not.toHaveBeenCalled();
 });
});

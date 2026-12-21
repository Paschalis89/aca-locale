import {describe,it,expect,vi} from 'vitest';
import {SeoStudioService} from './seo-studio.service.js';
const at=new Date('2026-12-21T11:00:00Z');
const item={id:'i-1',jobId:'j-1',status:'VALIDATED',sourceDigest:'now',translatedValue:'Candidate',approvedValue:null};
const row={id:'state-1',status:'MISSING',translatedValue:null,scannedAt:at,translationUpdatedAt:null,
 field:{id:'f',key:'meta_title',sourceValue:'Titolo',sourceDigest:'now',sourceLocale:'it',resource:{resourceType:'PRODUCT',shopifyResourceId:'gid://shopify/Product/123',fields:[{sourceValue:'Opera'}]},jobItems:[item]}};
function setup(records:any[]=[row],locales=['en','ja']){
 const tx={translationState:{findMany:vi.fn().mockResolvedValueOnce(locales.map(targetLocale=>({targetLocale}))).mockResolvedValueOnce(records)}};
 const prisma={shop:{findUnique:vi.fn().mockResolvedValue({id:'s',sourceLocale:'it'})},$transaction:vi.fn(async (fn:any)=>fn(tx))};
 return {service:new SeoStudioService(prisma as any),prisma,tx};
}
describe('read-only SEO studio',()=>{
 it('queries persisted states for the authenticated shop and locale, not the jobs cache',async()=>{
   const {service,prisma,tx}=setup();const result=await service.snapshot('test.myshopify.com','en');
   expect(prisma.shop.findUnique).toHaveBeenCalledWith({where:{shopifyDomain:'test.myshopify.com'},select:{id:true,sourceLocale:true}});
   expect(tx.translationState.findMany).toHaveBeenNthCalledWith(1,expect.objectContaining({where:{field:expect.objectContaining({deletedAt:null,resource:{shopId:'s',deletedAt:null}})}}));
   expect(tx.translationState.findMany).toHaveBeenNthCalledWith(2,expect.objectContaining({take:2001,where:{targetLocale:'en',field:expect.objectContaining({resource:{shopId:'s',deletedAt:null}})}}));
   const query=tx.translationState.findMany.mock.calls[1][0];
   expect(query.select.field.select.jobItems.where).toMatchObject({job:{shopId:'s',targetLocale:'en'},status:{in:['VALIDATED','NEEDS_REVIEW','APPROVED','PUBLISHED']}});
   expect(result.rows[0]).toMatchObject({status:'MISSING',translatedValue:null,title:'Opera',candidate:{id:'i-1',value:'Candidate'}});
   expect(Object.keys(result.rows[0])).not.toContain('field');
 });
 it('keeps scan text separate from approval and rejects stale candidates',async()=>{
   const stale={...row,field:{...row.field,jobItems:[{...item,sourceDigest:'old'}]}};
   const published={...row,field:{...row.field,jobItems:[{...item,status:'PUBLISHED',approvedValue:'different'}]}};
   const approved={...row,status:'TRANSLATED',translatedValue:'Stored',field:{...row.field,jobItems:[{...item,status:'APPROVED',approvedValue:'Edited'}]}};
   const {service}=setup([stale,published,approved]);
   const result=await service.snapshot('shop');
   expect(result.rows.map(r=>r.candidate?.value??null)).toEqual([null,null,'Edited']);
   expect(result.rows[2].translatedValue).toBe('Stored');
 });
 it('bounds the query and reports truncation',async()=>{
   const {service}=setup(Array.from({length:2001},(_,i)=>({...row,id:String(i)})));
   const result=await service.snapshot('shop');expect(result.rows).toHaveLength(2000);expect(result.truncated).toBe(true);
 });
 it('returns a truthful empty snapshot when no locale has been scanned',async()=>{
   const {service,tx}=setup([],[]);expect(await service.snapshot('shop')).toMatchObject({locale:null,locales:[],rows:[],truncated:false});
   expect(tx.translationState.findMany).toHaveBeenCalledOnce();
 });
 it('rejects invalid locale and unregistered shop before fetching data',async()=>{
   const {service,prisma,tx}=setup();
   await expect(service.snapshot('shop','en/../../')).rejects.toThrow('Invalid SEO locale');
   prisma.shop.findUnique.mockResolvedValueOnce(null);
   await expect(service.snapshot('shop')).rejects.toThrow('Shop not registered');
   expect(tx.translationState.findMany).not.toHaveBeenCalled();
 });
});

import {describe,it,expect,vi} from 'vitest';
import {TranslationJobsService} from './translation-jobs.service.js';
const gid='gid://shopify/Metaobject/123';
const keys=['title','short_description','description','seo_title','seo_description','hero_image','status','ticketing_type'];
function setup(){
 const states=keys.map(key=>({status:'MISSING',field:{id:key,key,type:'SINGLE_LINE_TEXT_FIELD',sourceValue:'Testo',
   sourceDigest:'current',sourceLocale:'it',resource:{resourceType:'METAOBJECT',shopifyResourceId:gid}}}));
 const findMany=vi.fn().mockResolvedValue(states);
 const findClaims=vi.fn().mockResolvedValue([{fieldId:'title',sourceDigest:'current',status:'APPROVED'}]);
 const create=vi.fn().mockImplementation(({data})=>Promise.resolve(data));
 const tx={$queryRaw:vi.fn(),translationState:{findMany},translationJobItem:{findMany:findClaims},translationJob:{create}};
 const db={shop:{findUnique:vi.fn().mockResolvedValue({id:'s',sourceLocale:'it',languages:[{language:{locale:'en'}}]})},$transaction:vi.fn(async (fn:any)=>fn(tx))};
 return {service:new TranslationJobsService(db as never),db,tx,findMany,findClaims,create};
}
describe('13D.2.2 exact metaobject manual admission',()=>{
 it('locks and queues eligible unclaimed fields for one shop, locale and exact GID',async()=>{
   const {service,tx,findMany,create,findClaims}=setup();
   const job=await service.create('shop',{targetLocale:'en',resourceTypes:['METAOBJECT'],shopifyResourceIds:[gid]});
   expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
   expect(findMany.mock.calls[0][0].where.field.resource).toEqual({shopId:'s',deletedAt:null,resourceType:{in:['METAOBJECT']},shopifyResourceId:{in:[gid]}});
   expect(findClaims.mock.calls[0][0].where.fieldId.in).toEqual(keys.slice(0,5));
   expect(create.mock.calls[0][0].data.items.create.map((i:any)=>i.fieldId)).toEqual(keys.slice(1,5));
   expect(job.totalItems).toBe(4);
 });
 it('rejects broad, mixed, malformed and multi-resource jobs before locking',async()=>{
   const {service,db}=setup();
   for(const body of [
     {resourceTypes:['METAOBJECT']},
     {resourceTypes:['METAOBJECT','PRODUCT'],shopifyResourceIds:[gid]},
     {resourceTypes:['METAOBJECT'],shopifyResourceIds:['gid://shopify/Product/123']},
     {resourceTypes:['METAOBJECT'],shopifyResourceIds:[gid,'gid://shopify/Metaobject/456']}
   ])await expect(service.create('shop',{targetLocale:'en',...body})).rejects.toThrow();
   expect(db.$transaction).not.toHaveBeenCalled();
 });
});

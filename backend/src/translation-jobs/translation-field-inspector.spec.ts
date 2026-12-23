import {describe,it,expect,vi} from 'vitest';
import {TranslationJobsService} from './translation-jobs.service.js';
const scope={locale:'en',type:'ARTICLE',resource:'gid://shopify/Article/123',fieldId:'field123'};
const state={status:'TRANSLATED',translatedValue:'English',scannedAt:new Date('2026-12-22T00:00:00Z'),field:{id:'field123',key:'body_html',type:'TEXT',sourceValue:'Italiano',sourceDigest:'current'}};
function setup(value:typeof state|null=state){
  const findFirst=vi.fn().mockResolvedValue(value);
  const updatedAt=new Date('2026-12-22T00:00:00Z');
  const findMany=vi.fn().mockResolvedValueOnce([{id:'current-item',jobId:'current-job',status:'PUBLISHED',updatedAt}]).mockResolvedValueOnce([{id:'old-item',jobId:'old-job',status:'PUBLISHED',updatedAt}]);
  const tx={translationState:{findFirst},translationJobItem:{findMany}};
  const db={shop:{findUnique:vi.fn().mockResolvedValue({id:'s',sourceLocale:'it',languages:[{language:{locale:'en'}}]})},$transaction:vi.fn(async (fn:any)=>fn(tx))};
  return {service:new TranslationJobsService(db as any),db,findFirst,findMany};
}
describe('12V.3 exact read-only field inspector',()=>{
  it('scopes both reads to shop, resource, source and target; sorts by snapshot',async()=>{
    const {service,db,findFirst,findMany}=setup();
    const result=await service.inspectField('shop.myshopify.com',scope);
    expect(db.shop.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{shopifyDomain:'shop.myshopify.com'}}));
    expect(findFirst.mock.calls[0][0].where).toEqual({targetLocale:'en',field:{id:'field123',sourceLocale:'it',deletedAt:null,resource:{shopId:'s',deletedAt:null,resourceType:{in:['ARTICLE']},shopifyResourceId:{in:[scope.resource]}}}});
    for(const [input] of findMany.mock.calls)expect(input).toMatchObject({where:{fieldId:'field123',job:{shopId:'s',targetLocale:'en',sourceLocale:'it'}},take:5});
    expect(findMany.mock.calls[0][0].where.sourceDigest).toBe('current');
    expect(findMany.mock.calls[1][0].where.sourceDigest).toEqual({not:'current'});
    expect(result).toMatchObject({sourceValue:'Italiano',translatedValue:'English',jobs:[{id:'current-item',currentSnapshot:true},{id:'old-item',currentSnapshot:false}]});
  });
  it('bounds both previews and preserves outdated translation',async()=>{
    const {service}=setup({...state,status:'OUTDATED',translatedValue:'y'.repeat(5000),field:{...state.field,sourceValue:'x'.repeat(5000)}});
    const result=await service.inspectField('shop',scope);
    expect(result).toMatchObject({status:'OUTDATED',sourceTruncated:true,translatedTruncated:true});
    expect(result.sourceValue.length).toBe(4000);expect(result.translatedValue?.length).toBe(4000);
  });
  it.each([{resource:'gid://shopify/Product/123'},{locale:'it'},{locale:'de'},{product:'gid://shopify/Product/123'},{fieldId:''},{type:'METAOBJECT',resource:'gid://shopify/Article/123'}])('rejects invalid scope %o before reading fields',async extra=>{
    const {service,db}=setup();await expect(service.inspectField('shop',{...scope,...extra})).rejects.toThrow();expect(db.$transaction).not.toHaveBeenCalled();
  });
  it.each([null,{...state,field:{...state.field,type:'URI'}},{...state,field:{...state.field,key:'handle'}},{...state,status:'EMPTY_SOURCE'}])('rejects missing or technical field',async value=>{
    const {service,findMany}=setup(value);await expect(service.inspectField('shop',scope)).rejects.toThrow();expect(findMany).not.toHaveBeenCalled();
  });
  it('allows exact read-only metaobject inspector',async()=>{
    const {service,findFirst}=setup();
    const resource='gid://shopify/Metaobject/123';
    await service.inspectField('shop',{...scope,type:'METAOBJECT',resource});
    expect(findFirst.mock.calls[0][0].where.field.resource).toEqual({shopId:'s',deletedAt:null,resourceType:{in:['METAOBJECT']},shopifyResourceId:{in:[resource]}});
  });
  it('blocks unscoped manual metaobject jobs before any transaction',async()=>{
    const {service,db}=setup();await expect(service.create('shop',{targetLocale:'en',resourceTypes:['METAOBJECT'],maxItems:1} as any)).rejects.toThrow('Metaobject manual jobs require one exact selected resource');expect(db.$transaction).not.toHaveBeenCalled();
  });
});

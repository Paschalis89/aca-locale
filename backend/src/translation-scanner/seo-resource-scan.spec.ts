import {describe,it,expect,vi} from 'vitest';
import {TranslationScannerService} from './translation-scanner.service.js';
const gid='gid://shopify/Metaobject/123';
const dto={resourceType:'METAOBJECT',targetLocale:'en',completeScan:false,scopedResourceId:gid,resources:[{resourceId:gid,content:[{key:'seo_title',locale:'it',value:'Ceramica',digest:'digest',type:'SINGLE_LINE_TEXT_FIELD'}],translations:[]}]};
describe('Exact SEO resource scans',()=>{
 it('writes one resource only and computes the exact local summary',async()=>{
  const tx={translationResource:{upsert:vi.fn(async()=>({id:'selected'}))},translationField:{upsert:vi.fn(async()=>({id:'field'})),updateMany:vi.fn()},translationState:{upsert:vi.fn()}};
  const db:any={shop:{findUnique:vi.fn(async()=>({id:'shop-a'}))},$transaction:vi.fn(async(fn:any)=>fn(tx)),translationResource:{count:vi.fn(async()=>1)},translationState:{findMany:vi.fn(async()=>[{status:'MISSING'}])}};
  const service=new TranslationScannerService(db);
  const result=await service.sync('shop-a.myshopify.com',dto);
  expect(result).toMatchObject({resources:1,fields:1,missing:1});
  expect(db.$transaction).toHaveBeenCalledOnce();
  expect(tx.translationResource.upsert).toHaveBeenCalledWith(expect.objectContaining({create:expect.objectContaining({shopId:'shop-a',shopifyResourceId:gid,resourceType:'METAOBJECT'})}));
  expect(tx.translationField.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({resourceId:'selected'})}));
  expect(db.translationResource.count).toHaveBeenCalledWith({where:expect.objectContaining({shopifyResourceId:gid})});
 });
 it('rejects fallback, mismatch, wrong locale and empty payload before any write',async()=>{
  const db:any={shop:{findUnique:vi.fn(async()=>({id:'shop-a'}))},$transaction:vi.fn()};
  const service=new TranslationScannerService(db);
  for(const sample of [{...dto,completeScan:true},{...dto,resourceType:'PRODUCT'},{...dto,seenResourceIds:[gid]},{...dto,resources:[]},{...dto,resources:[...dto.resources,...dto.resources]},{...dto,resources:[{...dto.resources[0],content:[]}]},{...dto,targetLocale:'it'}])await expect(service.sync('shop-a.myshopify.com',sample)).rejects.toThrow();
  expect(db.$transaction).not.toHaveBeenCalled();
 });
});

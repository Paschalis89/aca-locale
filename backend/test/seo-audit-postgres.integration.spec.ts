import {randomUUID} from 'node:crypto';
import {describe,expect,it,vi} from 'vitest';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../src/generated/prisma/client.js';
import {SeoAuditService} from '../src/translation-jobs/seo-audit.service.js';
import {TranslationScannerService} from '../src/translation-scanner/translation-scanner.service.js';
const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13D.3 PostgreSQL technical audit reservation and history',()=>{
 it('enforces exact shop+locale scope, serial claims, stop and persistent reports without translation writes',async()=>{
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:5})});
  const ids:string[]=[];
  try{
   const language=await db.language.upsert({where:{locale:'en'},create:{locale:'en',name:'English'},update:{}});
   const shop=await db.shop.create({data:{shopifyDomain:'qa-'+randomUUID()+'.myshopify.com',sourceLocale:'it',languages:{create:{languageId:language.id,published:true}}}});ids.push(shop.id);
   const other=await db.shop.create({data:{shopifyDomain:'qa-'+randomUUID()+'.myshopify.com',sourceLocale:'it',languages:{create:{languageId:language.id,published:true}}}});ids.push(other.id);
   const scanner=new TranslationScannerService(db as never);
   const scan=async(domain:string,gid:string)=>scanner.sync(domain,{resourceType:'PRODUCT',targetLocale:'en',completeScan:false,scopedResourceId:gid,resources:[{resourceId:gid,content:[{key:'title',locale:'it',type:'TEXT',value:'Ceramica',digest:'digest-title'}],translations:[]}]});
   const first='gid://shopify/Product/100',second='gid://shopify/Product/101',foreign='gid://shopify/Product/102';
   await scan(shop.shopifyDomain,first);await scan(shop.shopifyDomain,second);await scan(other.shopifyDomain,foreign);
   let finish!:()=>void;
   let started!:()=>void; const ready=new Promise<void>(r=>started=r);
   const inspect=vi.fn(async(_domain:string,_locale:string,resource:any)=>{
    await new Promise<void>(resolve=>{finish=resolve;started();});
    return {...resource,checkedAt:new Date().toISOString(),pages:[],reason:'MARKET_URL_UNAVAILABLE',omitted:0};
   });
   const api=new SeoAuditService(db as never,{inspect} as never);
   const domain=shop.shopifyDomain;
   const translationBefore=await db.translationState.findMany({where:{field:{resource:{shopId:shop.id}}},orderBy:{id:'asc'}});
   await expect(api.start(domain,{locale:'fr',gids:[first]})).rejects.toThrow('SEO_AUDIT_LOCALE_UNPUBLISHED');
   await expect(api.start(domain,{locale:'en',gids:[foreign]})).rejects.toThrow('SEO_AUDIT_RESOURCE_UNAVAILABLE');
   await expect(api.start(domain,{locale:'en',gids:['https://example.com']})).rejects.toThrow('SEO_AUDIT_INVALID_SCOPE');
   const start=await api.start(domain,{locale:'en',gids:[first,second]});
   await expect(api.start(domain,{locale:'en',gids:[first]})).rejects.toThrow('SEO_AUDIT_IN_PROGRESS');
   await expect(api.step(other.shopifyDomain,start.id)).rejects.toThrow('SEO_AUDIT_RUN_UNAVAILABLE');
   await new Promise(r=>setTimeout(r,600));
   const one=api.step(domain,start.id);await ready;
   const two=await api.step(domain,start.id);expect(two.busy).toBe(true);
   const stop=await api.stop(domain,start.id);expect(stop.status).toBe('STOPPED');expect(stop.busy).toBe(true);
   finish();expect((await one).status).toBe('STOPPED');
   const persisted=(await api.history(domain,'en')).runs[0];
   expect(persisted).toMatchObject({status:'STOPPED',completed:1,total:2,busy:false});
   expect(persisted.results).toMatchObject([{gid:first,reason:'MARKET_URL_UNAVAILABLE'}]);
   expect((await api.history(other.shopifyDomain,'en')).runs).toEqual([]);
   expect((await api.history(domain,'fr')).runs).toEqual([]);
   await api.step(domain,start.id);expect(inspect).toHaveBeenCalledTimes(1);
   await expect(api.start(domain,{locale:'en',gids:[first]})).rejects.toThrow('SEO_AUDIT_RATE_LIMIT');
   // No translation/usage mutation; a new explicit audit completes and is saved alongside the stopped one.
   await db.seoTechnicalAuditRun.update({where:{id:start.id},data:{createdAt:new Date(Date.now()-11000)}});
   inspect.mockImplementationOnce(async(_domain,_locale,resource)=>({...resource,checkedAt:new Date().toISOString(),pages:[],reason:'MARKET_URL_UNAVAILABLE',omitted:0}));
   const retry=await api.start(domain,{locale:'en',gids:[first]});
   await new Promise(r=>setTimeout(r,600));
   expect(await api.step(domain,retry.id)).toMatchObject({status:'COMPLETED',completed:1,total:1});
   expect((await api.history(domain,'en')).runs.map(x=>x.status)).toEqual(['COMPLETED','STOPPED']);
   await db.seoTechnicalAuditRun.update({where:{id:retry.id},data:{createdAt:new Date(Date.now()-11000)}});
   const stale=await api.start(domain,{locale:'en',gids:[first]});
   await db.seoTechnicalAuditRun.update({where:{id:stale.id},data:{updatedAt:new Date(Date.now()-16*60000)}});
   expect((await api.history(domain,'en')).runs[0].status).toBe('INTERRUPTED');
   expect(await api.step(domain,stale.id)).toMatchObject({status:'INTERRUPTED',completed:0});
   expect(await db.translationState.findMany({where:{field:{resource:{shopId:shop.id}}},orderBy:{id:'asc'}})).toEqual(translationBefore);
   expect(await db.translationJob.count({where:{shopId:shop.id}})).toBe(0);
   expect(await db.translationUsageEvent.count({where:{shopId:shop.id}})).toBe(0);
  }finally{await db.shop.deleteMany({where:{id:{in:ids}}});await db.$disconnect();}
 },30000);
});

import {randomUUID,randomBytes} from 'node:crypto';
import {describe,it,expect,vi} from 'vitest';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../src/generated/prisma/client.js';
import {SeoAdvisorService} from '../src/translation-jobs/seo-advisor.service.js';
import {TranslationValidatorService} from '../src/translation-validation/translation-validator.service.js';
import {GscService} from '../src/translation-jobs/gsc.service.js';
import {GSC_SCOPE,defaultFilters} from '../src/translation-jobs/gsc-domain.js';
const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13D.5 isolated PostgreSQL and fake Google',()=>{
 it('binds one-time OAuth to browser, isolates shops, preserves report and inspection without writes',async()=>{
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:8})});
  const ids:string[]=[],host='example.com',property='sc-domain:'+host,domain='qa-'+randomUUID()+'.myshopify.com',other='qa-'+randomUUID()+'.myshopify.com';
  const env={GSC_CLIENT_ID:'qa-client',GSC_CLIENT_SECRET:'qa-secret',GSC_REDIRECT_URI:'https://app.example.com/gsc/callback',GSC_TOKEN_KEY:randomBytes(32).toString('base64')};
  Object.entries(env).forEach(([k,v])=>vi.stubEnv(k,v));
  const f=defaultFilters(),page='https://example.com/en/products/ceramic',metrics={clicks:1,impressions:100,ctr:.01,position:10};
  const calls:string[]=[];
  vi.stubGlobal('fetch',vi.fn(async (input:string,init:RequestInit)=>{
   calls.push(input);
   if(input==='https://oauth2.googleapis.com/token')return Response.json({access_token:'access',refresh_token:'refresh-qa',scope:GSC_SCOPE});
   if(input==='https://www.googleapis.com/webmasters/v3/sites')return Response.json({siteEntry:[{siteUrl:property,permissionLevel:'siteOwner'},{siteUrl:'sc-domain:other.com',permissionLevel:'siteOwner'}]});
   if(input.endsWith('/searchAnalytics/query')){
    const b=JSON.parse(String(init.body)),keys=b.dimensions.map((d:string)=>({date:b.startDate,page,query:'vietri ceramics',country:'usa',device:'DESKTOP'} as Record<string,string>)[d]);
    return Response.json({rows:[{keys,...metrics}]});
   }
   if(input.endsWith('/sitemaps'))return Response.json({sitemap:[{path:'https://example.com/sitemap.xml',errors:'0',warnings:'0'}]});
   if(input.endsWith('/urlInspection/index:inspect'))return Response.json({inspectionResult:{indexStatusResult:{verdict:'FAIL',coverageState:'Password protected'}}});
   if(input==='https://oauth2.googleapis.com/revoke')return new Response(null,{status:200});
   throw Error('Unexpected Google request');
  }));
  try{
   const a=await db.shop.create({data:{shopifyDomain:domain,primaryDomainHost:host,sourceLocale:'it'}});ids.push(a.id);
   const b=await db.shop.create({data:{shopifyDomain:other,primaryDomainHost:'other.com',sourceLocale:'it'}});ids.push(b.id);
   const language=await db.language.upsert({where:{locale:'en'},create:{locale:'en',name:'English'},update:{}});
   await db.shopLanguage.create({data:{shopId:a.id,languageId:language.id}});
   const resource=await db.translationResource.create({data:{shopId:a.id,resourceType:'PRODUCT',shopifyResourceId:'gid://shopify/Product/123',fields:{create:{key:'seo_title',type:'SINGLE_LINE_TEXT_FIELD',sourceLocale:'it',sourceValue:'Ceramiche di Vietri',sourceDigest:'qa',states:{create:{targetLocale:'en',status:'TRANSLATED',translatedValue:'Vietri ceramics'}}}}},include:{fields:{include:{states:true}}}});
   const mapping=await db.seoKeywordMapping.create({data:{shopId:a.id,resourceId:resource.id,locale:'en',country:'US',marketId:'',keywords:[{phrase:'Vietri ceramics',role:'PRIMARY',intent:'COMMERCIAL'}]}});
   const service=new GscService(db as never);
   expect((await service.status(domain)).connected).toBe(false);
   const {ticket}=await service.begin(domain),launch=await service.launch(ticket),params=new URL(launch.url).searchParams;
   expect(params.get('scope')).toBe(GSC_SCOPE);expect(params.get('code_challenge_method')).toBe('S256');expect(params.get('access_type')).toBe('offline');
   await expect(service.launch(ticket)).rejects.toThrow();
   await expect(service.callback({state:params.get('state'),proof:'x'.repeat(43),code:'qa-code'})).rejects.toThrow();
   expect(calls).toHaveLength(0);
   await service.callback({state:params.get('state'),proof:launch.proof,code:'qa-code'});
   await expect(service.callback({state:params.get('state'),proof:launch.proof,code:'qa-code'})).rejects.toThrow();
   expect((await service.status(domain)).properties).toHaveLength(1);
   const c=await db.gscConnection.findUnique({where:{shopId:a.id}});expect(c?.refreshCipher).not.toContain('refresh-qa');expect(c?.enabled).toBe(false);
   await expect(service.select(domain,'sc-domain:other.com')).rejects.toThrow();
   await service.select(domain,property);
   await expect(service.select(other,property)).rejects.toThrow();
   const attempts=await Promise.allSettled([service.sync(domain,f),service.sync(domain,f)]);
   expect(attempts.filter(x=>x.status==='fulfilled')).toHaveLength(1);
   let state=await service.status(domain);
   for(let i=0;i<100&&state.runs[0]?.status==='RUNNING';i++){await new Promise(r=>setTimeout(r,50));state=await service.status(domain);}
   expect(state.runs[0].status).toBe('COMPLETED');
   expect(state.selected?.report.total).toMatchObject(metrics);expect(state.selected?.report.trend).toHaveLength(28);
   expect(await db.gscDay.count({where:{shopId:a.id}})).toBe(28);
   expect(await service.advisorEvidence(domain,resource.shopifyResourceId,'en','US')).toBeNull();
   await db.gscResourceLink.create({data:{shopId:a.id,resourceId:resource.id,locale:'en',urls:[page]}});
   const resourceData=await service.resourceData(domain,resource.shopifyResourceId,'en');
   expect(resourceData.mappings[0].metrics[0]).toMatchObject({phrase:'Vietri ceramics',metrics:{clicks:1,impressions:100}});
   expect((await service.advisorEvidence(domain,resource.shopifyResourceId,'en','US'))?.queries).toHaveLength(1);
   expect(await service.advisorEvidence(domain,resource.shopifyResourceId,'en','JP')).toBeNull();
   const advisor=new SeoAdvisorService(db as never,{getProviderAvailability:()=>[]} as never,{resolveRulesForText:async()=>[]} as never,new TranslationValidatorService(),service);
   const id=resource.fields[0].states[0].id;
   const editorial=await advisor.get(domain,id,mapping.id),real=await advisor.get(domain,id,mapping.id,true);
   expect(editorial.googleContext).toBeNull();expect(real.googleContext?.reportId).toBe(state.selected?.id);
   expect(real.fingerprint).not.toBe(editorial.fingerprint);
   await expect(service.resourceData(other,resource.shopifyResourceId,'en')).rejects.toThrow();
   const isolated=await service.status(other,state.selected!.id);expect(isolated.selected).toBeNull();
   await expect(service.inspect(domain,'https://evil.com/')).rejects.toThrow();
   expect((await service.inspect(domain,page)).result).toMatchObject({status:'COMPLETED',verdict:'FAIL'});
   expect((await service.inspections(domain))).toHaveLength(1);
   await service.schedule(domain,true);expect((await service.status(domain)).enabled).toBe(true);
   await service.schedule(domain,false);
   expect((await service.disconnect(domain)).revoked).toBe(true);
   expect((await service.status(domain)).connected).toBe(false);
   expect(await db.gscReport.count({where:{shopId:a.id}})).toBe(1);
   expect(await db.translationJob.count({where:{shopId:a.id}})).toBe(0);
   expect(await db.translationUsageEvent.count({where:{shopId:a.id}})).toBe(0);
  }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();await db.shop.deleteMany({where:{id:{in:ids}}});await db.$disconnect();}
 },45000);
});

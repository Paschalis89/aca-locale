import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { ThemeTranslationDraftsService } from '../src/translation-jobs/theme-translation-drafts.service.js';

// Only a disposable QA database. Never point this variable at production.
const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('12T canonical theme draft on PostgreSQL',()=>{
  it('creates a footer draft, appends disjoint keys concurrently without duplicating and preserves approved/publication history',async()=>{
    const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:4})});
    const domain=`qa-${randomUUID()}.myshopify.com`;
    let shopId:string|undefined;
    try {
      const language=await prisma.language.upsert({where:{locale:'en'},update:{},create:{locale:'en',name:'English'}});
      const shop=await prisma.shop.create({data:{shopifyDomain:domain,sourceLocale:'it',languages:{create:{languageId:language.id}}}});
      shopId=shop.id;
      const service=new ThemeTranslationDraftsService(prisma as never);
      const base={themeId:'191569199431',targetLocale:'en',resourceGid:'gid://shopify/OnlineStoreThemeSectionGroup/footer-group?theme_id=191569199431'};
      const created=await service.create(domain,{...base,selectedFields:[{key:'old',digest:'digest-historical'}]});
      expect(created.resourceType).toBe('ONLINE_STORE_THEME_SECTION_GROUP');
      const old={key:'old',digest:'digest-historical',itemStatus:'PUBLISHED',translatedValue:'Historic',publishedAt:new Date().toISOString()};
      await prisma.themeTranslationDraft.update({where:{id:created.id},data:{status:'PUBLISHED',selectedFields:[old]}});
      const r=await Promise.allSettled([service.create(domain,{...base,selectedFields:[{key:'new',digest:'fresh'}]}),service.create(domain,{...base,selectedFields:[{key:'new',digest:'fresh'}]})]);
      expect(r.filter(x=>x.status==='fulfilled')).toHaveLength(1);
      const row=await prisma.themeTranslationDraft.findUniqueOrThrow({where:{id:created.id}});
      expect(row.selectedFields).toEqual([old,{key:'new',digest:'fresh'}]);
      expect(row.status).toBe('PARTIAL_REVIEW');
      expect(await prisma.themeTranslationDraft.count({where:{shopId}})).toBe(1);
      const index=await service.index(domain,base.themeId,base.targetLocale);
      expect(index).toEqual([{id:created.id,resourceGid:base.resourceGid,status:'PARTIAL_REVIEW',archived:false,fields:[{key:'old',status:'PUBLISHED'},{key:'new',status:'PENDING'}]}]);
      await expect(service.create(domain,{...base,themeId:'222',selectedFields:[{key:'bad',digest:'fresh'}]})).rejects.toThrow();
      await prisma.translationWorkspaceEvent.create({data:{shopId,kind:'THEME',workId:created.id,action:'ARCHIVE'}});
      await expect(service.create(domain,{...base,selectedFields:[{key:'new2',digest:'fresh'}]})).rejects.toThrow();
      expect((await prisma.themeTranslationDraft.findUniqueOrThrow({where:{id:created.id}})).selectedFields).toEqual(row.selectedFields);
      expect(await prisma.translationJob.count({where:{shopId}})).toBe(0);
    } finally {if(shopId)await prisma.shop.deleteMany({where:{id:shopId}});await prisma.$disconnect();}
  },30000);
});

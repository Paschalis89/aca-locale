import {createHmac,randomUUID} from 'node:crypto';
import {describe,it,expect} from 'vitest';
import {PrismaPg} from '@prisma/adapter-pg';
import {PrismaClient} from '../src/generated/prisma/client.js';
import {ThemeDraftTranslationService} from '../src/translation-jobs/theme-draft-translation.service.js';
import type {RecoveryProof} from '../src/translation-jobs/theme-source-recovery.js';
const url=process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13C.5.3 PostgreSQL recovery',()=>{
 it('serializes competing relink/archive operations and retains the historical proposal without billing',async()=>{
  const db=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:4})});
  const shop='qa-'+randomUUID()+'.myshopify.com',secret='test-only',gid='gid://shopify/OnlineStoreThemeJsonTemplate/collection?theme_id=123';
  try{
    const tenant=await db.shop.create({data:{shopifyDomain:shop,sourceLocale:'it'}});
    const old={key:'gone',digest:'old',sourceValue:'Ceramiche',translatedValue:'Ceramics',itemStatus:'APPROVED',reviewRevision:'r1',validationPassed:true,aiReview:{revision:'r1',issues:[{message:'Salvata'}]}};
    const draft=await db.themeTranslationDraft.create({data:{shopId:tenant.id,themeId:'123',resourceType:'ONLINE_STORE_THEME_JSON_TEMPLATE',resourceGid:gid,sourceLocale:'it',targetLocale:'en',status:'NEEDS_REVIEW',selectedFields:[old,{key:'other',digest:'other',itemStatus:'PUBLISHED'}]}});
    const base={draftId:draft.id,gid,themeId:'123',locale:'en',sourceLocale:'it',oldKey:old.key,oldDigest:old.digest,revision:'r1',missing:true as const};
    const relink:RecoveryProof={...base,action:'RELINK',candidate:{key:'new',digest:'fresh',value:'Ceramiche di Vietri',type:'SINGLE_LINE_TEXT_FIELD',targetDigest:null,targetOutdated:false}};
    const archive:RecoveryProof={...base,action:'ARCHIVE_FIELD'};
    const service=new ThemeDraftTranslationService(db as never,{get:()=>secret} as never,{} as never,{} as never,{} as never);
    const run=(proof:RecoveryProof)=>{const at=String(Date.now()),sig=createHmac('sha256',secret).update(`theme-recovery\n${at}\n${shop}\n${JSON.stringify(proof)}`).digest('hex');return service.recoverMissingField(shop,draft.id,{confirm:true,proof},'qa',at,sig)};
    const results=await Promise.allSettled([run(relink),run(archive)]);
    expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
    const saved=await db.themeTranslationDraft.findUniqueOrThrow({where:{id:draft.id}});
    const fields=saved.selectedFields as any[];
    expect(fields[0]).toMatchObject({translatedValue:old.translatedValue,aiReview:old.aiReview});
    expect(['NEEDS_REVIEW','OBSOLETE']).toContain(fields[0].itemStatus);
    expect(fields[1]).toEqual({key:'other',digest:'other',itemStatus:'PUBLISHED'});
    expect(await db.translationUsageEvent.count({where:{shopId:tenant.id}})).toBe(0);
  }finally{await db.shop.deleteMany({where:{shopifyDomain:shop}});await db.$disconnect();}
 },30000);
});

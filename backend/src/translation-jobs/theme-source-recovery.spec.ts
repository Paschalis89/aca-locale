import { createHmac } from 'node:crypto';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';
import { verifyThemeRecovery, type RecoveryProof } from './theme-source-recovery.js';

const shop='aca.myshopify.com',secret='test-only',id='draft-1',gid='gid://shopify/OnlineStoreThemeJsonTemplate/collection?theme_id=123';
const old={key:'old',digest:'old-digest',sourceValue:'Ceramiche',translatedValue:'Ceramics',itemStatus:'APPROVED',reviewRevision:'r1',reviewedAt:'2026-12-23T12:00:00Z',validationPassed:true,aiReview:{revision:'r1',issues:[{message:'Salvata'}]}};
const sibling={key:'other',digest:'d',itemStatus:'PUBLISHED'};
const proof:RecoveryProof={action:'RELINK',draftId:id,gid,themeId:'123',locale:'en',sourceLocale:'it',oldKey:old.key,oldDigest:old.digest,revision:'r1',missing:true,candidate:{key:'new',digest:'new-digest',value:'Ceramica di Vietri',type:'SINGLE_LINE_TEXT_FIELD',targetDigest:null,targetOutdated:false}};
function sign(p:RecoveryProof,stamp=String(Date.now()),domain=shop){return [stamp,createHmac('sha256',secret).update(`theme-recovery\n${stamp}\n${domain}\n${JSON.stringify(p)}`).digest('hex')] as const;}
function setup(){
 let draft:any={id,shopId:'s',themeId:'123',resourceGid:gid,sourceLocale:'it',targetLocale:'en',status:'NEEDS_REVIEW',updatedAt:new Date(),selectedFields:[structuredClone(old),structuredClone(sibling)]};
 const tx={translationWorkspaceEvent:{findFirst:vi.fn().mockResolvedValue(null)},$queryRaw:vi.fn(),themeTranslationDraft:{updateMany:vi.fn(async({data}:any)=>{draft={...draft,...data};return {count:1}})}};
 const prisma={shop:{findUnique:vi.fn().mockResolvedValue({id:'s'})},themeTranslationDraft:{findFirst:vi.fn(async()=>structuredClone(draft))},$transaction:vi.fn(async(fn:any)=>fn(tx))};
 const providers={getProvider:vi.fn()};
 const service=new ThemeDraftTranslationService(prisma as any,{get:()=>secret} as any,providers as any,{} as any,{} as any);
 return {service,prisma,tx,providers,current:()=>draft};
}
describe('13C.5.3 theme field recovery',()=>{
 it('requires a current signed proof, exact shop and safe candidate',()=>{
  expect(verifyThemeRecovery(shop,proof,secret,...sign(proof))).toEqual(proof);
  expect(()=>verifyThemeRecovery('other.myshopify.com',proof,secret,...sign(proof))).toThrow();
  expect(()=>verifyThemeRecovery(shop,proof,secret,...sign(proof,String(Date.now()-120000)))).toThrow();
  const bad={...proof,candidate:{...proof.candidate!,value:'<script>unsafe</script>'}};
  expect(()=>verifyThemeRecovery(shop,bad,secret,...sign(bad))).toThrow();
  expect(()=>verifyThemeRecovery(shop,{...proof,oldDigest:'forged'},secret,...sign(proof))).toThrow();
 });
 it('relinks only the verified field and retains prior version and AI observations; no provider call',async()=>{
  const x=setup();
  expect(await x.service.recoverMissingField(shop,id,{proof,confirm:true},'qa',...sign(proof))).toMatchObject({key:'new',status:'NEEDS_REVIEW',published:false});
  expect(x.current().selectedFields[0]).toMatchObject({key:'new',digest:'new-digest',sourceValue:proof.candidate!.value,translatedValue:old.translatedValue,itemStatus:'NEEDS_REVIEW',aiReview:old.aiReview,revisionHistory:[{sourceKey:'old',sourceDigest:'old-digest',sourceValue:old.sourceValue,aiReview:old.aiReview,sourceChanged:true}]});
  expect(x.current().selectedFields[0].validationPassed).toBeUndefined();
  expect(x.current().selectedFields[1]).toEqual(sibling);
  expect(x.providers.getProvider).not.toHaveBeenCalled();
 });
 it('archives only the missing field, rejects duplicate targets and stale revision',async()=>{
  const x=setup();
  const duplicate={...proof,candidate:{...proof.candidate!,key:'other'}};
  await expect(x.service.recoverMissingField(shop,id,{proof:duplicate,confirm:true},'qa',...sign(duplicate))).rejects.toThrow();
  await expect(x.service.recoverMissingField(shop,id,{proof,confirm:false},'qa',...sign(proof))).rejects.toThrow();
  const {candidate:_,...base}=proof;
  const archive:RecoveryProof={...base,action:'ARCHIVE_FIELD'};
  expect(await x.service.recoverMissingField(shop,id,{proof:archive,confirm:true},'qa',...sign(archive))).toMatchObject({status:'OBSOLETE'});
  expect(x.current().selectedFields[0]).toMatchObject({key:'old',itemStatus:'OBSOLETE',archivedFieldStatus:'APPROVED',aiReview:old.aiReview,translatedValue:old.translatedValue});
  expect(x.current().selectedFields[1]).toEqual(sibling);
  await expect(x.service.recoverMissingField(shop,id,{proof,confirm:true},'qa',...sign(proof))).rejects.toThrow();
  expect(x.providers.getProvider).not.toHaveBeenCalled();
 });
});

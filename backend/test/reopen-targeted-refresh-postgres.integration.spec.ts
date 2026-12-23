import { randomUUID, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { WorkspaceLifecycleService } from '../src/translation-jobs/workspace-lifecycle.service.js';

// Only a disposable QA database, never production.
const url = process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13C.5 targeted source refresh', () => {
  it('updates the scanner digest, retains the approval history and rejects stale or tampered proofs', async () => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url!, max: 1 }) });
    const domain = `qa-${randomUUID()}.myshopify.com`;
    let shopId: string | undefined;
    const secret = process.env.SHOPIFY_API_SECRET;
    process.env.SHOPIFY_API_SECRET = 'release-test-only';
    try {
      const shop = await prisma.shop.create({data:{shopifyDomain:domain,sourceLocale:'it',settings:{create:{requireHumanReview:true,enableAiReview:false}}}});
      shopId=shop.id;
      const resource=await prisma.translationResource.create({data:{shopId,resourceType:'ARTICLE',shopifyResourceId:'gid://shopify/Article/1'}});
      const field=await prisma.translationField.create({data:{resourceId:resource.id,key:'body_html',type:'HTML',sourceLocale:'it',sourceValue:'<p>Vietri</p>',sourceDigest:'old-digest',states:{create:{targetLocale:'en',status:'MISSING',scannedAt:new Date(0)}}}});
      const job=await prisma.translationJob.create({data:{shopId,sourceLocale:'it',targetLocale:'en',origin:'MANUAL',status:'COMPLETED',totalItems:1,completedItems:1,items:{create:{fieldId:field.id,status:'APPROVED',sourceValue:field.sourceValue,sourceDigest:field.sourceDigest,translatedValue:'<p>Vietri</p>',approvedAt:new Date(),approvedValue:'<p>Vietri</p>'}}},include:{items:true}});
      const old=job.items[0];
      const service=new WorkspaceLifecycleService(prisma as never);
      const auth={shopDomain:domain,destination:`https://${domain}`,userId:'qa'};
      const proof={kind:'STANDARD',workId:job.id,field:old.id,gid:resource.shopifyResourceId,key:field.key,originalDigest:'old-digest',digest:'new-digest',sourceValue:field.sourceValue,sourceLocale:'it',targetLocale:'en',revision:old.updatedAt.toISOString(),targetDigest:null,targetOutdated:false};
      const stamp=String(Date.now());
      const sign=(p:object)=>createHmac('sha256','release-test-only').update(`reopen-discarded\n${stamp}\n${domain}\n${JSON.stringify(p)}`).digest('hex');
      const action={kind:'STANDARD',workId:job.id,field:old.id,action:'REVISE'};
      const changed={...proof,sourceValue:'<p>Cambiato</p>'};
      await expect(service.act(auth,{...action,proof:changed},stamp,sign(proof))).rejects.toThrow();
      await expect(service.act(auth,{...action,proof:changed},stamp,sign(changed))).rejects.toThrow();
      const result=await service.act(auth,{...action,proof},stamp,sign(proof)) as Awaited<ReturnType<typeof service.revise>>;
      expect(result.changed).toBe(true);
      expect(result.sourceVerifiedAt).toBeTruthy();
      expect(await prisma.translationField.findUniqueOrThrow({where:{id:field.id}})).toMatchObject({sourceDigest:'new-digest',sourceValue:field.sourceValue});
      const state=await prisma.translationState.findUniqueOrThrow({where:{fieldId_targetLocale:{fieldId:field.id,targetLocale:'en'}}});
      expect(state.status).toBe('MISSING');
      expect(state.scannedAt.getTime()).toBeGreaterThan(0);
      expect(await prisma.translationJobItem.findUniqueOrThrow({where:{id:old.id}})).toMatchObject({status:'REJECTED',approvedValue:old.approvedValue,sourceDigest:'old-digest'});
      expect(await prisma.translationJobItem.findUniqueOrThrow({where:{id:result.itemId}})).toMatchObject({status:'NEEDS_REVIEW',translatedValue:old.approvedValue,approvedAt:null,sourceDigest:'new-digest',regeneratedFromItemId:old.id});
      expect(await prisma.translationUsageEvent.count({where:{shopId}})).toBe(0);
    } finally {
      if(secret===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=secret;
      if(shopId)await prisma.shop.deleteMany({where:{id:shopId}});
      await prisma.$disconnect();
    }
  },30000);
});

describe.skipIf(!url)('13C.5.2 changed-source standard reopening',()=>{
  it('refreshes only the attested field and creates a manual proposal, never a provider request',async()=>{
    const prisma=new PrismaClient({adapter:new PrismaPg({connectionString:url!,max:1})});
    const domain='qa-'+randomUUID()+'.myshopify.com',secret=process.env.SHOPIFY_API_SECRET;
    process.env.SHOPIFY_API_SECRET='release-test-only';
    try{
      const shop=await prisma.shop.create({data:{shopifyDomain:domain,sourceLocale:'it',settings:{create:{requireHumanReview:true,enableAiReview:false}}}});
      const resource=await prisma.translationResource.create({data:{shopId:shop.id,resourceType:'ARTICLE',shopifyResourceId:'gid://shopify/Article/2'}});
      const field=await prisma.translationField.create({data:{resourceId:resource.id,key:'body_html',type:'HTML',sourceLocale:'it',sourceValue:'<p>Vietri</p>',sourceDigest:'old-digest',states:{create:{targetLocale:'en',status:'MISSING'}}}});
      const job=await prisma.translationJob.create({data:{shopId:shop.id,sourceLocale:'it',targetLocale:'en',origin:'MANUAL',status:'COMPLETED',totalItems:1,completedItems:1,items:{create:{fieldId:field.id,status:'APPROVED',sourceValue:field.sourceValue,sourceDigest:field.sourceDigest,translatedValue:'<p>Vietri</p>',approvedAt:new Date(),approvedValue:'<p>Vietri</p>'}}},include:{items:true}});
      const item=job.items[0],source='<p>Ceramica di Vietri</p>';
      const proof={kind:'STANDARD',workId:job.id,field:item.id,gid:resource.shopifyResourceId,key:field.key,originalDigest:'old-digest',digest:'new-digest',originalSourceValue:field.sourceValue,sourceValue:source,sourceLocale:'it',targetLocale:'en',revision:item.updatedAt.toISOString(),targetDigest:null,targetOutdated:false};
      const stamp=String(Date.now()),signature=createHmac('sha256','release-test-only').update(`reopen-discarded\n${stamp}\n${domain}\n${JSON.stringify(proof)}`).digest('hex');
      const service=new WorkspaceLifecycleService(prisma as never);
      const res:any=await service.act({shopDomain:domain,destination:'https://'+domain,userId:'qa'}, {kind:'STANDARD',workId:job.id,field:item.id,action:'REVISE',proof}, stamp,signature);
      expect(res.sourceChanged).toBe(true);
      expect(await prisma.translationField.findUniqueOrThrow({where:{id:field.id}})).toMatchObject({sourceValue:source,sourceDigest:'new-digest'});
      expect(await prisma.translationJobItem.findUniqueOrThrow({where:{id:item.id}})).toMatchObject({sourceValue:field.sourceValue,status:'REJECTED',approvedValue:item.approvedValue});
      expect(await prisma.translationJobItem.findUniqueOrThrow({where:{id:res.itemId}})).toMatchObject({sourceValue:source,sourceDigest:'new-digest',translatedValue:item.approvedValue,status:'NEEDS_REVIEW',approvedAt:null});
    }finally{await prisma.shop.deleteMany({where:{shopifyDomain:domain}});await prisma.$disconnect();if(secret===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=secret;}
  },30_000);
});

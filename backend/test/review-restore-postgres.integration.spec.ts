import { randomUUID, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { WorkspaceLifecycleService } from '../src/translation-jobs/workspace-lifecycle.service.js';

// Use ONLY a disposable QA database. Never set this variable to production.
const url = process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('13C.4 persisted AI review observations', () => {
  it.each(['APPROVED', 'PUBLISHED', 'REJECTED'] as const)('reopens %s article and retains the saved AI report without restoring approval', async status => {
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url!, max: 1 }) });
    const domain = `qa-${randomUUID()}.myshopify.com`;
    let shopId: string | undefined;
    try {
      const shop = await prisma.shop.create({ data: {
        shopifyDomain: domain, sourceLocale: 'it',
        settings: { create: { requireHumanReview: true, enableAiReview: false } },
      } });
      shopId = shop.id;
      const resource = await prisma.translationResource.create({ data: {
        shopId, resourceType: 'ARTICLE', shopifyResourceId: 'gid://shopify/Article/1',
      } });
      const field = await prisma.translationField.create({ data: {
        resourceId: resource.id, key: 'body_html', type: 'HTML', sourceLocale: 'it',
        sourceValue: '<p>Vietri</p>', sourceDigest: 'digest',
        states: { create: { targetLocale: 'en', status: status === 'PUBLISHED' ? 'TRANSLATED' : 'MISSING',
          translatedValue: status === 'PUBLISHED' ? '<p>Vietri</p>' : null } },
      } });
      const timestamp = new Date();
      const job = await prisma.translationJob.create({ data: {
        shopId, sourceLocale: 'it', targetLocale: 'en', origin: 'MANUAL', status: 'COMPLETED', totalItems: 1, completedItems: 1,
        items: { create: { fieldId: field.id, status, sourceDigest: field.sourceDigest,
          sourceValue: field.sourceValue, translatedValue: '<p>Old generated</p>', approvedValue: status==='REJECTED'?null:'<p>Vietri</p>',
          approvedAt: status==='REJECTED'?null:timestamp, humanReviewNote:status==='REJECTED'?'QA discard':null, humanReviewedAt: timestamp, publishedAt: status === 'PUBLISHED' ? timestamp : null,
          aiReviewedAt:timestamp,aiReviewScore:83,aiReviewProvider:'OPENAI',aiReviewModel:'qa-model',
          aiReviewIssues:{version:'ACA_CONTEXT_REVIEW_V1',issues:[{code:'STYLE',severity:'WARNING',message:'Osservazione salvata'}],
            context:{totalOccurrences:0,complete:true,rows:[]},correction:{state:'VALIDATED',score:95,issues:[]},requiresHumanReview:true},
          aiReviewSuggestedTranslation:'<p>New suggestion</p>',
          validationIssues: [{ code: 'GLOSSARY_MANUAL_EXCEPTION', manualException: { count: 1, reason: 'QA' } }] } },
      }, include: { items: true } });
      const old = job.items[0];
      const statesBefore = await prisma.translationState.findMany({ where: { fieldId: field.id } });
      const service = new WorkspaceLifecycleService(prisma as never);
      const auth = { shopDomain: domain, destination: `https://${domain}`, userId: 'qa-actor' };
      const proof={kind:'STANDARD',workId:job.id,field:old.id,gid:resource.shopifyResourceId,key:field.key,digest:field.sourceDigest,sourceValue:field.sourceValue,sourceLocale:'it',targetLocale:'en',revision:old.updatedAt.toISOString(),targetDigest:null,targetOutdated:false};
      const stamp=String(Date.now()), secret=process.env.SHOPIFY_API_SECRET;
      process.env.SHOPIFY_API_SECRET='release-test-only';
      const signature=createHmac('sha256','release-test-only').update(`reopen-discarded
${stamp}
${domain}
${JSON.stringify(proof)}`).digest('hex');
      let result:Awaited<ReturnType<typeof service.revise>>;
      try{
        if(status==='REJECTED'){
          const input={kind:'STANDARD',workId:job.id,field:old.id,action:'REOPEN_DISCARDED',proof};
          result=await service.act(auth,input,stamp,signature) as Awaited<ReturnType<typeof service.revise>>;
        }else result=await service.revise(auth, job.id, old.id);
      }finally{if(secret===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=secret;}
      expect(result).toMatchObject({ changed: true });
      const previous = await prisma.translationJobItem.findUniqueOrThrow({ where: { id: old.id } });
      expect(previous).toEqual({ ...old, status: status === 'APPROVED' ? 'REJECTED' : status, updatedAt: previous.updatedAt });
      const revised = await prisma.translationJobItem.findUniqueOrThrow({ where: { id: result.itemId }, include: { job: true } });
      expect(revised).toMatchObject({ status: 'NEEDS_REVIEW', translatedValue: status==='REJECTED'?old.translatedValue:old.approvedValue, regeneratedFromItemId: old.id,
        approvedAt: null, approvedValue: null, publishedAt: null, validationIssues: null, job: { status: 'COMPLETED', origin: 'MANUAL' } });
      expect(revised.aiReviewedAt).toEqual(timestamp);
      expect(revised.aiReviewIssues).toMatchObject({historical:status!=='REJECTED',issues:[{message:'Osservazione salvata'}]});
      expect(revised.aiReviewSuggestedTranslation).toBe(status==='REJECTED'?old.aiReviewSuggestedTranslation:null);
      expect(revised.aiReviewPassed).toBeNull();
      expect(await prisma.translationState.findMany({ where: { fieldId: field.id } })).toEqual(statesBefore);
    } finally {
      if (shopId) await prisma.shop.deleteMany({ where: { id: shopId } });
      await prisma.$disconnect();
    }
  }, 30000);
});

import { randomUUID, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { WorkspaceLifecycleService } from '../src/translation-jobs/workspace-lifecycle.service.js';

// Use ONLY a disposable QA database. Never set this variable to production.
const url = process.env.ACA_LOCK_TEST_DATABASE_URL;
describe.skipIf(!url)('12S.1 manual revision with real database constraints', () => {
  it.each(['APPROVED', 'PUBLISHED', 'REJECTED'] as const)('reopens %s article, preserves its complete snapshot and records exactly one revision', async status => {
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
          await expect(service.act(auth,input,stamp,'0'.repeat(64))).rejects.toThrow();
          result=await service.act(auth,input,stamp,signature) as Awaited<ReturnType<typeof service.revise>>;
          await expect(service.act(auth,input,stamp,signature)).rejects.toThrow();
        }else result=await service.revise(auth, job.id, old.id);
      }finally{if(secret===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=secret;}
      expect(result).toMatchObject({ changed: true });
      const previous = await prisma.translationJobItem.findUniqueOrThrow({ where: { id: old.id } });
      expect(previous).toEqual(status === 'APPROVED'
        ? { ...old, status: 'REJECTED', updatedAt: previous.updatedAt }
        : old);
      const revised = await prisma.translationJobItem.findUniqueOrThrow({ where: { id: result.itemId }, include: { job: true } });
      expect(revised).toMatchObject({ status: 'NEEDS_REVIEW', translatedValue: status==='REJECTED'?old.translatedValue:old.approvedValue, regeneratedFromItemId: old.id,
        approvedAt: null, approvedValue: null, publishedAt: null, validationIssues: null, job: { status: 'COMPLETED', origin: 'MANUAL' } });
      expect(await prisma.translationState.findMany({ where: { fieldId: field.id } })).toEqual(statesBefore);
      const audit = await prisma.translationWorkspaceEvent.findMany({ where: { shopId, action: 'REVISE' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ kind: 'STANDARD', workId: result.jobId, field: result.itemId, actorId: 'qa-actor' });
      expect(JSON.parse(audit[0].note!)).toMatchObject({ previousJobId: job.id, previousItemId: old.id, previousStatus: status });
      await expect(service.revise(auth, job.id, old.id)).rejects.toThrow();
      expect(await prisma.translationWorkspaceEvent.count({ where: { shopId, action: 'REVISE' } })).toBe(1);

      // Verify that the widened constraints still reject malformed events.
      const base = { shopId, kind: 'STANDARD', workId: job.id };
      for (const invalid of [
        { action: 'DELETE', field: null }, { action: 'REVISE', field: null },
        { action: 'REVISE', field: old.id, kind: 'THEME' },
        { action: 'DISCARD', field: null }, { action: 'ARCHIVE', field: old.id }, { action: 'RESTORE', field: old.id },
      ]) {
        await expect(prisma.translationWorkspaceEvent.create({ data: { ...base, ...invalid } })).rejects.toThrow();
      }
      for (const valid of [{ action: 'ARCHIVE', field: null }, { action: 'RESTORE', field: null }, { action: 'DISCARD', field: old.id }]) {
        await prisma.translationWorkspaceEvent.create({ data: { ...base, ...valid } });
      }
    } finally {
      if (shopId) await prisma.shop.deleteMany({ where: { id: shopId } });
      await prisma.$disconnect();
    }
  }, 30000);
});

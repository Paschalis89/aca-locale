import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { GlossaryService } from '../glossary/glossary.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { TranslationPublicationService } from './translation-publication.service.js';
import { strictItemBlock, strictJobBlock } from './strict-publication-guard.js';

type RequestIdentity = { shopifyDomain: string; jobId: string; itemId: string; attemptToken: string };
type GatewayResult = { outcome: 'PUBLISHED' | 'RECONCILED' | 'SKIPPED' | 'FAILED' | 'READ_FAILED' | 'UNCERTAIN'; reason: string };
const valueDigest = (value: string | null) => createHash('sha256').update(value ?? '').digest('hex');
const outcomes = new Set(['PUBLISHED','RECONCILED','SKIPPED','FAILED','READ_FAILED','UNCERTAIN']);
const safeReason = (s: unknown) => typeof s === 'string' && /^[A-Z0-9_]{1,80}$/.test(s) ? s : 'GATEWAY_INVALID_RESULT';

@Injectable()
export class StrictTranslationPublicationService {
  private readonly logger = new Logger(StrictTranslationPublicationService.name);
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService,
    private readonly publication: TranslationPublicationService, private readonly glossary: GlossaryService,
    private readonly validator: TranslationValidatorService) {}

  private loadItem(identity: Omit<RequestIdentity, 'attemptToken'>) {
    return this.prisma.translationJobItem.findFirst({
      where: { id: identity.itemId, jobId: identity.jobId, job: { shop: { shopifyDomain: identity.shopifyDomain } } },
      include: { job: { include: { shop: { include: { settings: true, automationPolicy: true } } } },
        approvalDecision: true, publicationDecision: true,
        field: { include: { resource: true, states: { where: { targetLocale: 'en' } } } } },
    });
  }

  // Authenticated internal gateway calls this both before Shopify reads and
  // immediately before a mutation. It never authorizes arbitrary payloads.
  async authorize(identity: RequestIdentity, forWrite = false) {
    const item = await this.loadItem(identity);
    const claim = item?.publicationDecision;
    const p = item?.job.shop.automationPolicy;
    if (!item || !claim || claim.decision !== 'IN_PROGRESS' || claim.attemptToken !== identity.attemptToken ||
        claim.shopId !== item.job.shopId || claim.jobId !== item.jobId || claim.sourceDigest !== item.sourceDigest || claim.valueDigest !== valueDigest(item.approvedValue) ||
        !p?.publicationEnabledAt || +claim.publicationEnabledAt !== +p.publicationEnabledAt || claim.attempts < 1)
      return { allowed: false as const, reason: 'CLAIM_INACTIVE' };
    const reason = strictItemBlock(item);
    if (reason) return { allowed: false as const, reason };
    const run = await this.prisma.automationRun.findFirst({
      where: { id: item.job.automationKey!.slice('DEEPL_SCAN:'.length), shopId: item.job.shopId,
        deeplJobId: item.jobId, targetLocale: item.job.targetLocale },
      select: { id: true },
    });
    if (!run) return { allowed: false as const, reason: 'SCAN_LINK_MISSING' };
    // Existing HTML and local digest guard is retained.
    try {
      const prepared = await this.publication.prepare(identity.shopifyDomain, identity.jobId, identity.itemId, identity.attemptToken);
      if (prepared.alreadyPublished || !prepared.value || prepared.value !== item.approvedValue || prepared.sourceDigest !== item.sourceDigest)
        return { allowed: false as const, reason: 'SNAPSHOT_CHANGED' };
      // Re-read current rules before authorizing a Shopify write; old approval
      // alone is insufficient if terminology changed after validation.
      const glossaryRules = await this.glossary.resolveRulesForText(identity.shopifyDomain,
        item.job.sourceLocale, item.job.targetLocale, item.sourceValue);
      const review = this.validator.validate({ sourceValue: item.sourceValue, translatedValue: prepared.value,
        sourceLocale: item.job.sourceLocale, targetLocale: item.job.targetLocale,
        contentType: item.field.type, resourceType: item.field.resource.resourceType, fieldKey: item.field.key, glossaryRules });
      if (!review.passed || review.errorCount || review.warningCount)
        return { allowed: false as const, reason: 'GLOSSARY_REVALIDATION_BLOCKED' };
      if (forWrite) {
        // A single atomic write permit per item, even if the gateway request
        // is delivered twice. A lost permit response is not replayable.
        const permit = await this.prisma.automationPublicationDecision.updateMany({
          where: { attemptToken: identity.attemptToken, decision: 'IN_PROGRESS', writeAuthorizedAt: null,
            item: { status: 'APPROVED', provider: 'DEEPL', publishedAt: null, humanReviewedAt: null,
              approvedAt: item.approvedAt, approvedValue: item.approvedValue, translatedValue: item.translatedValue, sourceValue: item.sourceValue,
              sourceDigest: item.sourceDigest, validationPassed: true, validationErrors: 0, validationWarnings: 0,
              field: { sourceDigest: item.sourceDigest, sourceValue: item.sourceValue, deletedAt: null,
                resource: { deletedAt: null }, states: { some: { targetLocale: item.job.targetLocale, status: 'MISSING' } } },
              approvalDecision: { is: { decision: 'APPROVED', reason: 'STRICT_VALIDATION_PASSED', sourceDigest: item.sourceDigest,
                createdAt: { gte: claim.publicationEnabledAt } } },
              job: { provider: 'DEEPL', origin: 'MANUAL', automationKey: item.job.automationKey,
                createdAt: { gte: claim.publicationEnabledAt }, status: { in: ['COMPLETED','PARTIAL'] }, shop: { status: 'ACTIVE', settings: { is: { requireHumanReview: false, autoTranslate: false, autoPublish: false } },
                automationPolicy: { is: { enabled: true, mode: 'DEEPL', scope: 'SELECTED', autoApprove: true, autoApproveStrict: true,
                  autoPublish: true, publicationEnabledAt: claim.publicationEnabledAt } } } } } },
          data: { writeAuthorizedAt: new Date() },
        });
        if (permit.count !== 1) return { allowed: false as const, reason: 'WRITE_PERMIT_DENIED' };
      }
      return { allowed: true as const, payload: { resourceId: prepared.resourceId, resourceType: prepared.resourceType,
        key: prepared.key, sourceLocale: prepared.sourceLocale, targetLocale: prepared.targetLocale,
        sourceDigest: prepared.sourceDigest, value: prepared.value } };
    } catch { return { allowed: false as const, reason: 'LOCAL_PUBLICATION_GUARD' }; }
  }

  async publishEligibleItems(shopifyDomain: string, jobId: string) {
    const job = await this.prisma.translationJob.findFirst({
      where: { id: jobId, shop: { shopifyDomain } },
      include: { shop: { include: { settings: true, automationPolicy: true } }, items: { select: { id: true }, take: 10, orderBy: { createdAt: 'asc' } } },
    });
    const blocked = job ? strictJobBlock(job) : 'TRANSLATION_JOB_NOT_FOUND';
    if (!job || blocked) return { attempted: false, reason: blocked === 'PUBLICATION_NOT_OPTED_IN' ? 'AUTO_PUBLISH_DISABLED' : blocked };
    const url = this.config.get<string>('ACA_LOCALE_WEB_INTERNAL_URL');
    const secret = this.config.get<string>('ACA_LOCALE_INTERNAL_SECRET')?.trim();
    // Never use a user-supplied gateway URL for this Shopify write path.
    if (url !== 'http://web:3000' || !secret || secret.includes(','))
      return { attempted: false, reason: 'STRICT_GATEWAY_UNAVAILABLE' };
    let publishedItems = 0, alreadyPublishedItems = 0, blockedItems = 0, failedItems = 0;
    for (const ref of job.items) {
      // Re-read consent per item, not just at job start.
      const item = await this.loadItem({ shopifyDomain, jobId, itemId: ref.id });
      if (!item || strictJobBlock(item.job)) break;
      if (item.publicationDecision) { blockedItems++; continue; } // terminal or interrupted claim: no replay
      const reason = strictItemBlock(item);
      const attemptToken = randomUUID();
      const epoch = item.job.shop.automationPolicy!.publicationEnabledAt!;
      try {
        await this.prisma.automationPublicationDecision.create({ data: {
          shopId: job.shopId, jobId, itemId: item.id, sourceDigest: item.sourceDigest, valueDigest: valueDigest(item.approvedValue), publicationEnabledAt: epoch,
          attemptToken, decision: reason ? 'SKIPPED' : 'IN_PROGRESS', reason: reason ?? 'CLAIMED',
        } });
      } catch (error) {
        if ((error as {code?: string})?.code === 'P2002') { blockedItems++; continue; }
        throw error;
      }
      if (reason) { blockedItems++; continue; }
      const identity = { shopifyDomain, jobId, itemId: item.id, attemptToken };
      let result: GatewayResult = { outcome: 'FAILED', reason: 'NO_RESULT' };
      try {
        // Three bounded attempts, exclusively for failures known to precede a write.
        for (let attempt = 1; attempt <= 3; attempt++) {
          result = await this.callGateway(identity, url, secret, false);
          if (result.outcome !== 'READ_FAILED') break;
          if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 500));
        }
        // An ambiguous response may follow a committed Shopify mutation.
        // Perform ONE read-only reconciliation; never issue a second write.
        if (result.outcome === 'UNCERTAIN') {
          const reconciled = await this.callGateway(identity, url, secret, true);
          result = reconciled.outcome === 'RECONCILED' ? reconciled : { outcome: 'FAILED', reason: 'UNCERTAIN_NO_CONFIRMATION' };
        }
        if (result.outcome === 'PUBLISHED' || result.outcome === 'RECONCILED') {
          const confirmed = await this.confirm(item, attemptToken, result);
          if (confirmed) {
            if (result.outcome === 'PUBLISHED') publishedItems++; else alreadyPublishedItems++;
          } else { failedItems++; break; }
        } else {
          const skipped = result.outcome === 'SKIPPED';
          await this.finish(attemptToken, skipped ? 'SKIPPED' : 'FAILED', result.reason);
          if (skipped) blockedItems++; else { failedItems++; break; }
        }
      } catch {
        // Never retry a paid translation nor blindly replay a Shopify write.
        // A DB failure during confirmation leaves an explicit interrupted claim.
        failedItems++;
        this.logger.error(`Strict publication requires inspection: job ${jobId}, item ${item.id}`);
        break;
      }
    }
    return { attempted: true, reason: failedItems ? 'STRICT_PUBLICATION_ATTENTION_REQUIRED' :
      publishedItems || alreadyPublishedItems ? 'AUTO_PUBLISH_COMPLETED' : 'NO_AUTO_PUBLISH_ELIGIBLE_ITEMS',
      publishedItems, alreadyPublishedItems, blockedItems, failedItems };
  }

  private async callGateway(identity: RequestIdentity, url: string, secret: string, reconcileOnly: boolean): Promise<GatewayResult> {
    await this.prisma.automationPublicationDecision.updateMany({
      where: { attemptToken: identity.attemptToken, decision: 'IN_PROGRESS' }, data: { attempts: { increment: 1 } },
    });
    const authorized = await this.authorize(identity);
    if (!authorized.allowed) return { outcome: 'SKIPPED', reason: authorized.reason };
    try {
      const response = await fetch(`${url}/internal/shopify/strict-publish`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-ACA-Locale-Internal-Secret': secret },
        body: JSON.stringify({ ...identity, reconcileOnly }), redirect: 'error', signal: AbortSignal.timeout(35_000),
      });
      const data = await response.json() as GatewayResult;
      if (!response.ok || !outcomes.has(data?.outcome) || (reconcileOnly && data.outcome === 'PUBLISHED'))
        return { outcome: 'UNCERTAIN', reason: 'GATEWAY_UNCONFIRMED' };
      return { outcome: data.outcome, reason: safeReason(data.reason) };
    } catch { return { outcome: 'UNCERTAIN', reason: 'GATEWAY_UNCONFIRMED' }; }
  }

  private async finish(attemptToken: string, decision: 'SKIPPED' | 'FAILED', reason: string) {
    await this.prisma.automationPublicationDecision.updateMany({
      where: { attemptToken, decision: 'IN_PROGRESS' }, data: { decision, reason: safeReason(reason) },
    });
  }

  private async confirm(item: NonNullable<Awaited<ReturnType<StrictTranslationPublicationService['loadItem']>>>,
    attemptToken: string, result: GatewayResult) {
    // Remote success must precede local state changes. Audit and projection
    // are committed atomically. Do not label conflicting local edits published.
    return this.prisma.$transaction(async tx => {
      const claim = await tx.automationPublicationDecision.findUnique({ where: { attemptToken } });
      if (claim?.decision !== 'IN_PROGRESS') return false;
      if (!claim.writeAuthorizedAt) {
        await tx.automationPublicationDecision.update({where:{attemptToken},data:{decision:'FAILED',reason:'REMOTE_CONFIRMED_WITHOUT_PERMIT'}});
        return false;
      }
      const now = new Date();
      const changed = await tx.translationJobItem.updateMany({
        where: { id: item.id, jobId: item.jobId, status: 'APPROVED', sourceDigest: item.sourceDigest,
          approvedValue: item.approvedValue, approvedAt: item.approvedAt, sourceValue: item.sourceValue, translatedValue: item.translatedValue, humanReviewedAt: null, publishedAt: null,
          field: { sourceDigest: item.sourceDigest, deletedAt: null, resource: { deletedAt: null } } },
        data: { status: 'PUBLISHED', publishedAt: now, publicationActor:result.outcome==='PUBLISHED'?'AUTOMATIC':'RECONCILED' },
      });
      if (changed.count !== 1) {
        await tx.automationPublicationDecision.update({where:{attemptToken},data:{decision:'FAILED',reason:'REMOTE_CONFIRMED_LOCAL_CONFLICT'}});
        return false;
      }
      await tx.translationState.upsert({
        where: { fieldId_targetLocale: { fieldId: item.fieldId, targetLocale: item.job.targetLocale } },
        create: { fieldId: item.fieldId, targetLocale: item.job.targetLocale, status: 'TRANSLATED', translatedValue: item.approvedValue, translationUpdatedAt: now, scannedAt: now },
        update: { status: 'TRANSLATED', translatedValue: item.approvedValue, translationUpdatedAt: now, scannedAt: now },
      });
      await tx.automationPublicationDecision.update({where:{attemptToken},data:{decision:result.outcome,reason:result.reason}});
      return true;
    });
  }
}

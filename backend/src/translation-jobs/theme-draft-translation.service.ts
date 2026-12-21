import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { TranslationProviderRegistryService } from '../translation-engine/translation-provider-registry.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { GlossaryService } from '../glossary/glossary.service.js';

type DraftField = {
  key: string;
  digest: string;
  sourceValue?: string;
  translatedValue?: string;
  contentType?: string;
  itemStatus?: string;
  validationPassed?: boolean;
  validationIssues?: unknown;
  provider?: string;
  billedCharacters?: number;
  errorMessage?: string;
  reviewedAt?: string;
};
type VerifiedSource = { key: string; digest: string; sourceValue: string; contentType: 'HTML' | 'TEXT' };

/**
 * R4.7C: deliberately NOT a TranslationJob/BullMQ worker.
 * Only one Shopify-attested, freshly-read field is translated per explicit click.
 * No Shopify writes or publication routes exist in this service.
 */
@Injectable()
export class ThemeDraftTranslationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly providers: TranslationProviderRegistryService,
    private readonly validator: TranslationValidatorService,
    private readonly glossary: GlossaryService,
  ) {}

  private async ownedDraft(shopDomain: string, id: string) {
    const shop = await this.prisma.shop.findUnique({
      where: { shopifyDomain: shopDomain }, select: { id: true },
    });
    if (!shop) throw new NotFoundException('Shop not found.');
    const draft = await this.prisma.themeTranslationDraft.findFirst({
      where: { id, shopId: shop.id },
    });
    if (!draft) throw new NotFoundException('Theme draft not found.');
    return draft;
  }

  private asFields(value: unknown): DraftField[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > 50 ||
      value.some(x => !x || typeof x !== 'object' || typeof x.key !== 'string' || typeof x.digest !== 'string')) {
      throw new ConflictException('Corrupted theme draft fields.');
    }
    return value as DraftField[];
  }

  private verifyGatewayAttestation(shopDomain: string, draftId: string, field: VerifiedSource,
      timestamp: string | undefined, signature: string | undefined) {
    const secret = this.config.get<string>('SHOPIFY_API_SECRET');
    const at = Number(timestamp);
    if (!secret || !Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 60_000 ||
      !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new ForbiddenException('Missing or expired Shopify source attestation.');
    }
    const signedBody = JSON.stringify({ draftId, field });
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}\n${shopDomain}\n${signedBody}`).digest();
    const received = Buffer.from(signature, 'hex');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new ForbiddenException('Invalid Shopify source attestation.');
    }
  }

  async translateNext(shopDomain: string, id: string, payload: unknown,
      timestamp?: string, signature?: string) {
    const draft = await this.ownedDraft(shopDomain, id);
    if (!['DRAFT', 'PARTIAL_REVIEW'].includes(draft.status)) {
      throw new ConflictException('Draft is not available for a new translation.');
    }
    const field = (payload as { field?: VerifiedSource } | null)?.field;
    if (!field || typeof field !== 'object' || typeof field.key !== 'string' ||
      typeof field.digest !== 'string' || typeof field.sourceValue !== 'string' ||
      !['TEXT', 'HTML'].includes(field.contentType) || field.sourceValue.length > 25_000 ||
      !field.sourceValue.trim() || !field.digest.trim()) {
      throw new BadRequestException('Invalid verified Shopify source.');
    }
    this.verifyGatewayAttestation(shopDomain, id, field, timestamp, signature);
    const fields = this.asFields(draft.selectedFields);
    const next = fields.filter(f => f.itemStatus !== 'DISCARDED').find(f => !['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED'].includes(f.itemStatus ?? ''));
    if (!next) throw new ConflictException('All fields have already been translated.');
    if (next.key !== field.key || next.digest !== field.digest) {
      throw new ConflictException('Wrong field or stale Shopify digest.');
    }
    // Fail-closed on structural, script and technical source fields.
    if (/^\s*(?:shopify:\/\/|https?:\/\/)/i.test(field.sourceValue) ||
      /<\s*(?:script|style|iframe)\b/i.test(field.sourceValue) ||
      /\{[%{][\s\S]*?[%}]\}/.test(field.sourceValue) ||
      /^\s*[\[{]/.test(field.sourceValue) && /"(?:type|children|blocks)"\s*:/.test(field.sourceValue)) {
      throw new BadRequestException('Technical, Liquid or structured content must not be sent to DeepL.');
    }
    const claimed = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt, status: { in: ['DRAFT', 'PARTIAL_REVIEW'] } },
      data: { status: 'TRANSLATING' },
    });
    if (claimed.count !== 1) throw new ConflictException('Draft is being translated elsewhere.');
    const selected = fields.map(f => ({ ...f }));
    const item = selected.find(f => f.key === field.key)!;
    item.sourceValue = field.sourceValue;
    item.contentType = field.contentType;
    item.errorMessage = undefined;
    try {
      const glossaryRules = await this.glossary.resolveRulesForText(shopDomain, draft.sourceLocale,
        draft.targetLocale, field.sourceValue);
      const output = await this.providers.getProvider('DEEPL').translate({
        text: field.sourceValue, sourceLocale: draft.sourceLocale,
        targetLocale: draft.targetLocale, contentType: field.contentType,
        resourceType: draft.resourceType, fieldKey: field.key, glossaryRules,
      });
      const result = this.validator.validate({
        sourceValue: field.sourceValue, translatedValue: output.text,
        sourceLocale: draft.sourceLocale, targetLocale: draft.targetLocale,
        contentType: field.contentType, resourceType: draft.resourceType, fieldKey: field.key, glossaryRules,
      });
      item.translatedValue = output.text;
      item.validationPassed = result.passed;
      item.validationIssues = result.issues;
      item.provider = output.provider;
      item.billedCharacters = output.billedCharacters;
      item.itemStatus = result.passed ? 'NEEDS_REVIEW' : 'VALIDATION_FAILED';
    } catch (error) {
      item.itemStatus = 'FAILED';
      item.errorMessage = error instanceof Error ? error.message.slice(0, 400) : 'Translation provider failed';
    }
    const allTranslated = selected.every(f => ['NEEDS_REVIEW', 'APPROVED', 'PUBLISHED', 'DISCARDED'].includes(f.itemStatus ?? ''));
    return this.prisma.themeTranslationDraft.update({
      where: { id: draft.id },
      data: { selectedFields: selected as unknown as Prisma.InputJsonValue,
        status: allTranslated ? 'NEEDS_REVIEW' : 'PARTIAL_REVIEW' },
      select: { id: true, themeId: true, targetLocale: true, status: true, selectedFields: true },
    });
  }

  async review(shopDomain: string, id: string, key: string, decision: unknown) {
    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      throw new BadRequestException('Invalid review decision.');
    }
    const draft = await this.ownedDraft(shopDomain, id);
    if (!['NEEDS_REVIEW', 'PARTIAL_REVIEW'].includes(draft.status)) {
      throw new ConflictException('Draft is not available for human review.');
    }
    const fields = this.asFields(draft.selectedFields).map(f => ({ ...f }));
    const item = fields.find(f => f.key === key);
    if (!item || item.itemStatus !== 'NEEDS_REVIEW' || item.validationPassed !== true ||
      typeof item.translatedValue !== 'string' || !item.translatedValue.trim()) {
      throw new ConflictException('Only validated translations can be reviewed.');
    }
    item.itemStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    item.reviewedAt = new Date().toISOString();
    // Optimistic lock on updatedAt prevents concurrent review overwrites.
    const changed = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt,
        status: { in: ['NEEDS_REVIEW', 'PARTIAL_REVIEW'] } },
      data: { selectedFields: fields as unknown as Prisma.InputJsonValue },
    });
    if (changed.count !== 1) throw new ConflictException('Draft changed during review. Reload and retry.');
    return { id: draft.id, key, decision, status: 'SAVED_FOR_REVIEW_ONLY', published: false };
  }
  /** R4.8A.6: Shopify gateway sends an attested *verified* read-back receipt.
   * Browser-provided success signals cannot change publication state. */
  async recordPublication(shopDomain: string, id: string, body: unknown,
      timestamp?: string, signature?: string) {
    const receipt = body as { key?: unknown; digest?: unknown; value?: unknown;
      resourceGid?: unknown; locale?: unknown } | null;
    if (!receipt || typeof receipt.key !== 'string' || typeof receipt.digest !== 'string' ||
      typeof receipt.value !== 'string' || typeof receipt.resourceGid !== 'string' ||
      typeof receipt.locale !== 'string' || receipt.key.length > 300 ||
      receipt.value.length > 25_000) {
      throw new BadRequestException('Invalid publication verification receipt.');
    }
    const secret = this.config.get<string>('SHOPIFY_API_SECRET');
    const at = Number(timestamp);
    if (!secret || !Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 60_000 ||
        !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new ForbiddenException('Missing or expired gateway publication attestation.');
    }
    const expected = createHmac('sha256', secret).update(
      `${timestamp}\n${shopDomain}\n${JSON.stringify({ draftId: id, receipt })}`,
    ).digest();
    const actual = Buffer.from(signature, 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new ForbiddenException('Invalid gateway publication attestation.');
    }
    const draft = await this.ownedDraft(shopDomain, id);
    if (draft.resourceGid !== receipt.resourceGid || draft.targetLocale !== receipt.locale) {
      throw new ConflictException('Publication identity does not match draft.');
    }
    const fields = this.asFields(draft.selectedFields).map(field => ({ ...field }));
    const item = fields.find(field => field.key === receipt.key);
    if (!item || item.digest !== receipt.digest || item.validationPassed !== true ||
        item.translatedValue !== receipt.value || !['APPROVED', 'PUBLISHED'].includes(item.itemStatus ?? '')) {
      throw new ConflictException('Field is not approved or verified content differs.');
    }
    if (item.itemStatus === 'PUBLISHED') {
      return { id, key: receipt.key, status: 'PUBLISHED', alreadyRecorded: true };
    }
    item.itemStatus = 'PUBLISHED';
    (item as DraftField & { publishedAt?: string }).publishedAt = new Date().toISOString();
    const updated = await this.prisma.themeTranslationDraft.updateMany({
      where: { id: draft.id, shopId: draft.shopId, updatedAt: draft.updatedAt },
      data: { selectedFields: fields as unknown as Prisma.InputJsonValue },
    });
    if (updated.count !== 1) {
      throw new ConflictException('Draft changed during publication receipt. Reload and verify.');
    }
    return { id, key: receipt.key, status: 'PUBLISHED', alreadyRecorded: false };
  }

}

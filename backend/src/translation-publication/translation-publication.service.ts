import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import { GlossaryService } from '../glossary/glossary.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { hasSavedGlossaryExceptions, verifySavedGlossaryExceptions } from '../translation-validation/guided-glossary-review.js';
import { inspectShopifyHtml } from '../translation-validation/html-safety.js';

@Injectable()
export class TranslationPublicationService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly glossary?:GlossaryService, @Optional() private readonly validator?:TranslationValidatorService) {}

  async prepare(
    shopifyDomain: string,

    jobId: string,

    itemId: string,
    strictClaimToken?: string,
    manualStudio = false,
  ) {
    const item = await this.findItem(shopifyDomain, jobId, itemId);
    if (item.publicationDecision?.decision === 'IN_PROGRESS' && item.publicationDecision.attemptToken !== strictClaimToken) {
      throw new ConflictException('Automatic publication in progress; inspect its audit before manual publication.');
    }

    if (item.status === 'PUBLISHED') {
      return {
        itemId: item.id,

        jobId: item.jobId,

        alreadyPublished: true,

        resourceId: item.field.resource.shopifyResourceId,

        resourceType: item.field.resource.resourceType,

        key: item.field.key,

        sourceLocale: item.job.sourceLocale,

        targetLocale: item.job.targetLocale,

        sourceDigest: item.sourceDigest,

        value: item.approvedValue,
      };
    }

    if (item.status !== 'APPROVED') {
      throw new BadRequestException(
        `Translation item cannot be published from status "${item.status}".`,
      );
    }

    if (!item.approvedValue || item.approvedValue.trim().length === 0) {
      throw new BadRequestException('Translation item has no approved value.');
    }

    if (item.field.type?.toUpperCase() === 'HTML') {
      const problems = [
        ...inspectShopifyHtml(item.field.sourceValue, { source: true }),
        ...inspectShopifyHtml(item.approvedValue),
      ];
      if (problems.length) {
        throw new ConflictException({
          code: 'HTML_UNSAFE_FOR_PUBLICATION',
          message: 'HTML did not pass publication safety checks. Correct the Shopify source and regenerate/approve the translation.',
          issues: problems,
        });
      }
    }

    if (item.field.deletedAt) {
      throw new ConflictException({
        code: 'FIELD_DELETED',

        message:
          'The Shopify translatable field no longer exists on this resource.',

        deletedAt:
          item.field.deletedAt,
      });
    }

    if (item.field.resource.deletedAt) {
      throw new ConflictException({
        code: 'RESOURCE_DELETED',

        message:
          'The Shopify resource was deleted after this translation was generated.',

        deletedAt:
          item.field.resource.deletedAt,
      });
    }

    /*
     * First protection:
     * compare job snapshot against our latest
     * scanner projection.
     *
     * React Router will additionally compare
     * against LIVE Shopify immediately before
     * translationsRegister.
     */
    if (item.sourceDigest !== item.field.sourceDigest) {
      throw new ConflictException({
        code: item.field.sourceValue===item.sourceValue ? 'SOURCE_DIGEST_REFRESH_REQUIRED' : 'SOURCE_CHANGED',

        message:
          'The Shopify source content changed after the translation job was created. Rescan and regenerate the translation.',

        jobSourceDigest: item.sourceDigest,

        currentScannerDigest: item.field.sourceDigest,
      });
    }

    // Saved manual exceptions are admissible only for the exact approved
    // value and unchanged rules. They can never authorize an automatic write.
    const savedExceptions = hasSavedGlossaryExceptions(item.validationIssues);
    if(manualStudio || savedExceptions){
      if(!this.glossary || !this.validator || (savedExceptions && (strictClaimToken || !item.humanReviewedAt))) throw new ConflictException('Current manual publication validation unavailable.');
      const glossaryRules=await this.glossary.resolveRulesForText(shopifyDomain,item.job.sourceLocale,item.job.targetLocale,item.sourceValue);
      const input={sourceValue:item.sourceValue,translatedValue:item.approvedValue,sourceLocale:item.job.sourceLocale,targetLocale:item.job.targetLocale,
        contentType:item.field.type,resourceType:item.field.resource.resourceType,fieldKey:item.field.key,glossaryRules,includeGuidance:true};
      const validation=verifySavedGlossaryExceptions(input,this.validator.validate(input),JSON.stringify(['standard',shopifyDomain,item.jobId,item.id]),item.validationIssues);
      if(!validation.passed) throw new ConflictException({code:'GLOSSARY_VALIDATION_CHANGED',message:'Current glossary or validation changed. Reopen the item for manual review.'});
    }

    // A manually reopened translation carries the previous target snapshot.
    // The existing Shopify gateway checks it against the live global translation.
    let revisionTarget: { expectedTargetDigest: string | null } | undefined;
    if (item.regeneratedFromItemId) {
      const revision = await this.prisma.translationWorkspaceEvent.findFirst({
        where: { shopId: item.job.shopId, workId: item.jobId, field: item.id, action: 'REVISE', kind: 'STANDARD' },
        select: { note: true },
      });
      if (revision) {
        try {
          const note = JSON.parse(revision.note ?? '');
          if (note.previousItemId !== item.regeneratedFromItemId ||
              !(note.expectedTargetDigest === null || (typeof note.expectedTargetDigest === 'string' && /^[a-f0-9]{64}$/.test(note.expectedTargetDigest)))) throw new Error();
          revisionTarget = { expectedTargetDigest: note.expectedTargetDigest };
        } catch { throw new ConflictException('Revision target snapshot unavailable.'); }
      }
    }

    return {
      ...(revisionTarget ? { revisionTarget } : {}),
      itemId: item.id,

      jobId: item.jobId,

      alreadyPublished: false,

      resourceId: item.field.resource.shopifyResourceId,

      resourceType: item.field.resource.resourceType,

      key: item.field.key,

      sourceLocale: item.job.sourceLocale,

      targetLocale: item.job.targetLocale,

      sourceDigest: item.sourceDigest,

      value: item.approvedValue,
    };
  }

  async confirmPublished(
    shopifyDomain: string,

    jobId: string,

    itemId: string,
    expected?: { value?: string; sourceDigest?: string; publicationActor?: 'MANUAL'|'AUTOMATIC'|'RECONCILED' },
  ) {
    const item = await this.findItem(shopifyDomain, jobId, itemId);

    if (expected && (expected.value !== item.approvedValue || expected.sourceDigest !== item.sourceDigest)) {
      throw new ConflictException('Approval changed after Shopify publication. Reconcile manually.');
    }

    /*
     * Confirmation is idempotent.
     */
    if (item.status === 'PUBLISHED') {
      return item;
    }

    if (item.status !== 'APPROVED') {
      throw new BadRequestException(
        `Translation item cannot be marked as published from status "${item.status}".`,
      );
    }

    if (!item.approvedValue) {
      throw new BadRequestException('Translation item has no approved value.');
    }

    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      await tx.translationJobItem.update({
        where: {
          id: item.id, status: 'APPROVED', updatedAt: item.updatedAt,
        },

        data: {
          status: 'PUBLISHED',

          publishedAt: now,
          ...(expected?.publicationActor ? {publicationActor:expected.publicationActor} : {}),
        },
      });

      /*
       * Shopify remains the real source
       * of truth.
       *
       * This projection records the
       * successful publication immediately.
       * A future scan will independently
       * confirm it again.
       */
      await tx.translationState.upsert({
        where: {
          fieldId_targetLocale: {
            fieldId: item.fieldId,

            targetLocale: item.job.targetLocale,
          },
        },

        create: {
          fieldId: item.fieldId,

          targetLocale: item.job.targetLocale,

          status: 'TRANSLATED',

          translatedValue: item.approvedValue,

          translationUpdatedAt: now,

          scannedAt: now,
        },

        update: {
          status: 'TRANSLATED',

          translatedValue: item.approvedValue,

          translationUpdatedAt: now,

          scannedAt: now,
        },
      });

      return tx.translationJobItem.findUnique({
        where: {
          id: item.id,
        },

        include: {
          field: {
            select: {
              key: true,

              type: true,

              sourceLocale: true,

              resource: {
                select: {
                  resourceType: true,

                  shopifyResourceId: true,

                  deletedAt: true,
                },
              },
            },
          },
        },
      });
    });
  }

  private async findItem(
    shopifyDomain: string,

    jobId: string,

    itemId: string,
  ) {
    const item = await this.prisma.translationJobItem.findFirst({
      where: {
        id: itemId,

        jobId,

        job: {
          shop: {
            shopifyDomain,
          },
        },
      },

      include: {
        publicationDecision: { select: { decision: true, attemptToken: true } },
        job: {
          select: {
            id: true,
            shopId: true,

            sourceLocale: true,

            targetLocale: true,
          },
        },

        field: {
          select: {
            id: true,

            key: true,

            type: true,

            sourceLocale: true,

            sourceDigest: true,

            sourceValue: true,

            deletedAt: true,

            resource: {
              select: {
                resourceType: true,

                shopifyResourceId: true,

                deletedAt: true,
              },
            },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Translation job item not found.');
    }

    return item;
  }
}

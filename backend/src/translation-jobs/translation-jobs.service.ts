import { metaobjectJobFieldEligible } from './metaobject-job-fields.js';
import {isSeoScanResource} from '../translation-scanner/seo-resource-scope.js';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

import { selectedStoreResourceIds, isResourceGroup, filterResourceGroup } from './store-content-scope.js';
import { buildScanPlanner, plannerGroups, snapshotKey, type PlannerClaim } from './scan-job-planner.js';
import { lockTranslationScope, BLOCKING_TRANSLATION_ITEM_STATUSES } from '../translation-coordination/translation-scope-lock.js';

import type { CreateTranslationJobDto } from './dto/create-translation-job.dto.js';

type TranslationCandidateState = {
  status: string;
  field: {
    id: string;
    sourceValue: string;
    sourceDigest: string;
    key?: string;
    type?: string;
    sourceLocale?: string;
    resource?: { resourceType: string; shopifyResourceId: string };
  };
};

@Injectable()
export class TranslationJobsService {
  private static readonly STALE_RUNNING_MS = 5 * 60 * 1000;

  constructor(private readonly prisma: PrismaService) {}

  // Called in the same tenant/locale scope by preview and admission.
  private fieldScope(shopId: string, sourceLocale: string, resourceTypes: string[], product?: string, selectedIds?: string[]) {
    return {
      sourceLocale, deletedAt: null,
      resource: {
        shopId, deletedAt: null, resourceType: { in: resourceTypes },
        ...(product ? { shopifyResourceId: product } : selectedIds ? { shopifyResourceId: { in: selectedIds } } : {}),
      },
    };
  }

  async availability(shopifyDomain: string, query: {
    locale?: string; type?: string; product?: string; group?: string; page?: string; resource?: string;
  }) {
    const { locale, type, product, resource, group = 'all', page = '1' } = query;
    if (typeof locale !== 'string' || !/^[a-zA-Z0-9_-]{2,35}$/.test(locale) ||
        typeof type !== 'string' || (!['PRODUCT','COLLECTION','ARTICLE','BLOG','PAGE','METAOBJECT'].includes(type)&&!isSeoScanResource(type,resource)) ||
        (product !== undefined && (type !== 'PRODUCT' || typeof product !== 'string' ||
          !/^gid:\/\/shopify\/Product\/[1-9]\d{0,19}$/.test(product))) ||
        typeof page !== 'string' || !/^[1-9]\d{0,6}$/.test(page) ||
        !plannerGroups.some(value => value === group) ||
        (group === 'resource-fields' && resource === undefined) ||
        (resource !== undefined && (!isSeoScanResource(type, resource) || (product !== undefined && product !== resource)))) {
      throw new BadRequestException('Invalid availability scope.');
    }
    const shop = await this.prisma.shop.findUnique({
      where: { shopifyDomain }, select: { id: true, sourceLocale: true,
        languages: { select: { language: { select: { locale: true } } } } },
    });
    if (!shop) throw new NotFoundException('Shop is not registered.');
    const source = shop.sourceLocale;
    if (!source || source === locale || !shop.languages.some(row => row.language.locale === locale)) {
      throw new BadRequestException('Invalid availability locale.');
    }
    return this.prisma.$transaction(async tx => {
      const field = this.fieldScope(shop.id, source, [type], product, resource ? [resource] : undefined);
      const where = { targetLocale: locale, field };
      // One consistent read of all scanned field signatures, without body/translation values.
      const rawStates = await tx.translationState.findMany({
        where,
        select: { status: true, field: { select: { id: true, key: true, sourceDigest: true, type: true, ...(type==='METAOBJECT'?{sourceValue:true}:{}),
          resource: { select: { shopifyResourceId: true } } } } },
        orderBy: [{ updatedAt: 'asc' }, { fieldId: 'asc' }],
      });
      const states = rawStates.map(s => ({...s, field:{...s.field,translationExcluded:type==='METAOBJECT' && s.status!=='EMPTY_SOURCE' && !metaobjectJobFieldEligible(s.field)}}));
      const texts = states.filter(s => !s.field.translationExcluded && s.field.type !== 'URI' && ['MISSING','OUTDATED'].includes(s.status));
      const claims = await this.findSnapshotClaims(tx, shop.id, locale,
        states.filter(s => s.field.type !== 'URI').map(s => s.field.id), true);
      const available = new Set((await this.filterUnclaimedSnapshots(tx, shop.id, locale, texts, claims))
        .map(row => row.field.id));
      const plan = buildScanPlanner(states, claims, available);
      const m = plan.metrics;
      const counts = { available: m.available, assigned: m.assigned, uri: m.uri, translated: m.translated, empty: m.empty, ...(type==='METAOBJECT'?{excluded:m.excluded}:{}) };
      const byContent = isResourceGroup(group);
      const contentRows = byContent ? filterResourceGroup(plan.resources, group) : [];
      const matching = plan.fields.filter(f => group === 'resource-fields' ? true : group === 'all' ? ['available','assigned','uri','excluded'].includes(f.category)
        : group === 'duplicates' ? f.duplicate : f.category === group || f.stage === group);
      const total = byContent ? contentRows.length : matching.length;
      const size = 10;
      const current = Math.min(Number(page), Math.max(1, Math.ceil(total / size)));
      const offset = (current - 1) * size;
      const fields = byContent ? [] : matching.slice(offset, offset + size);
      const resources = byContent ? contentRows.slice(offset, offset + size) : [];
      const gids = [...new Set([...fields, ...resources].map(row => row.gid))];
      const titles = gids.length ? await tx.translationResource.findMany({
        where: { shopId: shop.id, deletedAt: null, resourceType: type, shopifyResourceId: { in: gids } },
        select: { shopifyResourceId: true, fields: { where: { key: 'title', sourceLocale: source, deletedAt: null },
          select: { sourceValue: true }, take: 1 } },
      }) : [];
      const titleByGid = new Map(titles.map(row => [row.shopifyResourceId, row.fields[0]?.sourceValue.slice(0,160) ?? null]));
      return { type, locale, product: product ?? null, resource: resource ?? null, source, group, counts, translatedText: m.translatedText,
        textTotal: m.textTotal, page: current, pages: Math.ceil(total / size), total,
        planner: { metrics: m, resources: plan.totals },
        fields: fields.map(row => ({ ...row, title: titleByGid.get(row.gid) ?? null })),
        resources: resources.map(row => ({ ...row, title: titleByGid.get(row.gid) ?? null })),
      };
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  // Read only: one exact tenant/resource/locale field, with bounded recorded text
  // and explicit current-source versus historical job associations.
  async inspectField(shopifyDomain: string, query: {
    locale?: string; type?: string; product?: string; resource?: string; fieldId?: string;
  }) {
    const {locale,type,product,resource,fieldId}=query;
    if (typeof locale !== 'string' || !/^[a-zA-Z0-9_-]{2,35}$/.test(locale) ||
        typeof type !== 'string' || !isSeoScanResource(type,resource) || typeof fieldId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(fieldId) ||
        (product !== undefined && (type !== 'PRODUCT' || product !== resource))) {
      throw new BadRequestException('Invalid field inspector scope.');
    }
    const shop=await this.prisma.shop.findUnique({where:{shopifyDomain},select:{id:true,sourceLocale:true,
      languages:{select:{language:{select:{locale:true}}}}}});
    if(!shop)throw new NotFoundException('Shop is not registered.');
    const source=shop.sourceLocale;
    if(!source || source===locale || !shop.languages.some(row=>row.language.locale===locale))
      throw new BadRequestException('Invalid field inspector locale.');
    return this.prisma.$transaction(async tx=>{
      const state=await tx.translationState.findFirst({where:{targetLocale:locale,field:{
        ...this.fieldScope(shop.id,source,[type],product,[resource]),id:fieldId}},
        select:{status:true,translatedValue:true,scannedAt:true,field:{select:{id:true,key:true,type:true,sourceValue:true,sourceDigest:true}}}});
      if(!state || state.field.type==='URI' || state.field.key==='handle' || state.status==='EMPTY_SOURCE')
        throw new NotFoundException('Inspectable text field not found.');
      const where={fieldId:state.field.id,job:{shopId:shop.id,targetLocale:locale,sourceLocale:source}};
      const select={id:true,jobId:true,status:true,updatedAt:true} as const;
      const orderBy=[{updatedAt:'desc' as const},{id:'desc' as const}];
      const current=await tx.translationJobItem.findMany({where:{...where,sourceDigest:state.field.sourceDigest},select,orderBy,take:5});
      const previous=await tx.translationJobItem.findMany({where:{...where,sourceDigest:{not:state.field.sourceDigest}},select,orderBy,take:5});
      const limit=4000;
      return {fieldId,resource,locale,source,status:state.status,scannedAt:state.scannedAt,
        sourceValue:state.field.sourceValue.slice(0,limit),sourceTruncated:state.field.sourceValue.length>limit,
        translatedValue:state.translatedValue?.slice(0,limit)??null,translatedTruncated:(state.translatedValue?.length??0)>limit,
        jobs:[...current.map(row=>({...row,currentSnapshot:true})),...previous.map(row=>({...row,currentSnapshot:false}))]};
    },{isolationLevel:'RepeatableRead',timeout:15000});
  }

  async create(
    shopifyDomain: string,

    body: CreateTranslationJobDto,
    internalAutomation?: { key: string; dailyCharacterLimit: number; perRunCharacterLimit: number },
  ) {
    const shop = await this.prisma.shop.findUnique({
      where: {
        shopifyDomain,
      },

      include: {
        aiConfiguration: true,

        languages: {
          include: {
            language: true,
          },
        },
      },
    });

    if (!shop) {
      throw new NotFoundException('Shop is not registered.');
    }

    if (!shop.sourceLocale) {
      throw new BadRequestException(
        'The shop source locale has not been synchronized yet.',
      );
    }

    const sourceLocale: string = shop.sourceLocale;
    const targetLocale = body.targetLocale.trim();

    if (targetLocale === shop.sourceLocale) {
      throw new BadRequestException(
        'Target locale cannot be the same as the source locale.',
      );
    }

    const targetLanguage = shop.languages.find(
      (shopLanguage) => shopLanguage.language.locale === targetLocale,
    );

    if (!targetLanguage) {
      throw new BadRequestException(
        `Locale "${targetLocale}" is not configured for this Shopify store.`,
      );
    }

    const resourceTypes = Array.from(
      new Set(
        body.resourceTypes.map((resourceType) =>
          resourceType.trim().toUpperCase(),
        ),
      ),
    );



    // A targeted job must be restricted to one canonical Shopify Product GID.
    // Validate before acquiring a DB transaction/lock to prevent a malformed
    // product identifier from silently falling back to a catalog-wide job.
    const isTargeted = body.shopifyProductId !== undefined;
    const shopifyProductId = body.shopifyProductId?.trim();
    if (isTargeted && (
      !shopifyProductId ||
      !/^gid:\/\/shopify\/Product\/[1-9][0-9]*$/.test(shopifyProductId) ||
      resourceTypes.length !== 1 ||
      resourceTypes[0] !== 'PRODUCT'
    )) {
      throw new BadRequestException(
        'A targeted translation job requires one valid Shopify Product GID and PRODUCT as the only resource type.',
      );
    }

    let selectedIds: string[] | undefined;
    try {
      selectedIds = selectedStoreResourceIds(body.shopifyResourceIds, resourceTypes, shopifyProductId);
      if (internalAutomation && selectedIds) throw new Error('Selection not allowed for automation.');
    } catch {
      throw new BadRequestException('Invalid selected Shopify content scope.');
    }
    const manualMetaobject = !internalAutomation && resourceTypes.includes('METAOBJECT');
    if (manualMetaobject && (resourceTypes.length!==1 || selectedIds?.length!==1)) {
      throw new BadRequestException('Metaobject manual jobs require one exact selected resource.');
    }
    const maxItems = body.maxItems ?? 100;

    return this.prisma.$transaction(async (tx) => {
      await lockTranslationScope(tx, shop.id, targetLocale);
      const states = (await tx.translationState.findMany({
        where: {
          targetLocale,

          OR: [
            {
              status: 'MISSING',
            },
            {
              status: 'OUTDATED',
            },
          ],

          field: {
            ...this.fieldScope(shop.id, sourceLocale, resourceTypes, shopifyProductId, selectedIds),
            type: { not: 'URI' },
          },
        },

        select: {
          status: true,

          field: {
            select: {
              id: true,

              sourceLocale: true,
              key: true,
              type: true,

              sourceValue: true,

              sourceDigest: true,

              resource: {
                select: {
                  resourceType: true,

                  shopifyResourceId: true,
                },
              },
            },
          },
        },

        orderBy: [
          {
            field: {
              resource: {
                resourceType: 'asc',
              },
            },
          },
          {
            updatedAt: 'asc',
          },
          { fieldId: 'asc' },
        ],

      })) as TranslationCandidateState[];

      const candidates = manualMetaobject ? states.filter(state=>metaobjectJobFieldEligible(state.field)) : states;
      let eligibleStates = await this.filterUnclaimedSnapshots(
        tx,
        shop.id,
        targetLocale,
        candidates,
      );
      if (internalAutomation) {
        // lockTranslationScope above serializes admissions for this shop/locale.
        // Conservative source-character admission, not a DeepL billing guarantee.
        const previous = await tx.translationJobItem.findMany({
          where: { job: { shopId: shop.id, targetLocale, automationKey: { startsWith: 'DEEPL_SCAN:' },
            createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } },
          select: { sourceValue: true },
        });
        const themeReserved = await tx.themeAutomationAttempt.aggregate({
          where:{shopId:shop.id,targetLocale,createdAt:{gte:new Date(Date.now()-24*60*60*1000)}},
          _sum:{characters:true},
        });
        const reserved = previous.reduce((total, item) => total + item.sourceValue.length, 0) + (themeReserved._sum.characters??0);
        const available = Math.min(internalAutomation.perRunCharacterLimit,
          Math.max(0, internalAutomation.dailyCharacterLimit - reserved));
        let admitted = 0;
        eligibleStates = eligibleStates.filter((state) => {
          const characters = state.field.sourceValue.length;
          if (characters === 0 || characters > 2000 || admitted + characters > available) return false;
          admitted += characters;
          return true;
        });
      }

      if (eligibleStates.length === 0) {
        // Read-only diagnostics for the selected shop/locale/resource scope.
        // URI fields are intentionally not translated; existing job snapshots
        // retain their deduplication protection, including VALIDATED/APPROVED.
        const excludedUriCount = await tx.translationState.count({
          where: {
            targetLocale,
            status: { in: ['MISSING', 'OUTDATED'] },
            field: {
              ...this.fieldScope(shop.id, sourceLocale, resourceTypes, shopifyProductId, selectedIds),
              type: 'URI',
            },
          },
        });
        throw new BadRequestException({
          code: candidates.length > 0
            ? 'TRANSLATION_FIELDS_ALREADY_ASSIGNED'
            : 'NO_ELIGIBLE_TRANSLATION_FIELDS',
          message: candidates.length > 0
            ? 'Eligible translation fields are already assigned to existing jobs.'
            : 'No eligible MISSING or OUTDATED translatable text fields are available.',
          blockedCount: candidates.length,
          excludedUriCount,
        });
      }

      const provider = internalAutomation ? 'DEEPL' : (shop.aiConfiguration?.translationProvider ?? null);

      const model = internalAutomation ? null : (shop.aiConfiguration?.translationModel ?? null);

      const fallbackProvider = internalAutomation ? null : (shop.aiConfiguration?.fallbackProvider ?? null);

      const fallbackModel = internalAutomation ? null :
        fallbackProvider === 'DEEPL' ? null : (shop.aiConfiguration?.fallbackModel ?? null);

      // Snapshot the configured reviewer for scheduled DeepL jobs as well; calls remain opt-in.
      const reviewProvider = shop.aiConfiguration?.reviewProvider ?? null;

      const reviewModel = shop.aiConfiguration?.reviewModel ?? null;

      return tx.translationJob.create({
        data: {
          shopId: shop.id,

          sourceLocale,

          targetLocale,

          status: 'QUEUED',

          origin: 'MANUAL',
          ...(internalAutomation ? { automationKey: internalAutomation.key } : {}),

          provider,
          model,
          fallbackProvider,
          fallbackModel,
          reviewProvider,
          reviewModel,

          totalItems: Math.min(eligibleStates.length, maxItems),

          items: {
            create: eligibleStates.slice(0, maxItems).map((state) => ({
              fieldId: state.field.id,

              sourceDigest: state.field.sourceDigest,

              sourceValue: state.field.sourceValue,

              status: 'PENDING',

              provider,
              model,
            })),
          },
        },

        include: this.jobInclude(),
      });
    }, { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 30000 });
  }


  /**
   * 10C - Create a translation job for one Shopify resource change.
   *
   * This method intentionally does NOT enqueue the job. 10C is only
   * responsible for deterministic job creation. Automatic BullMQ
   * execution is introduced in 10D so enabling 10C cannot unexpectedly
   * consume provider quota while we are still validating automation.
   */
  async createFromShopifyChange(
    shopifyDomain: string,

    input: {
      changeEventId: string;
      resourceType: string;
      shopifyResourceId: string;
      targetLocale: string;
      shopifyGatewayUrl?: string;
    },
  ) {
    const shop = await this.prisma.shop.findUnique({
      where: {
        shopifyDomain,
      },

      include: {
        settings: true,
        aiConfiguration: true,

        languages: {
          include: {
            language: true,
          },
        },
      },
    });

    if (!shop) {
      throw new NotFoundException('Shop is not registered.');
    }

    const targetLocale = input.targetLocale.trim();

    if (!shop.settings?.autoTranslate) {
      return {
        created: false,
        reason: 'AUTO_TRANSLATE_DISABLED',
        targetLocale,
        jobId: null,
        totalItems: 0,
      };
    }

    if (shop.status !== 'ACTIVE') {
      return {
        created: false,
        reason: 'SHOP_NOT_ACTIVE',
        targetLocale,
        jobId: null,
        totalItems: 0,
      };
    }

    if (!shop.sourceLocale) {
      return {
        created: false,
        reason: 'SOURCE_LOCALE_NOT_CONFIGURED',
        targetLocale,
        jobId: null,
        totalItems: 0,
      };
    }

    if (targetLocale === shop.sourceLocale) {
      return {
        created: false,
        reason: 'SOURCE_LOCALE',
        targetLocale,
        jobId: null,
        totalItems: 0,
      };
    }

    const targetLanguage = shop.languages.find(
      (shopLanguage) =>
        shopLanguage.language.locale === targetLocale,
    );

    if (!targetLanguage) {
      return {
        created: false,
        reason: 'TARGET_LOCALE_NOT_CONFIGURED',
        targetLocale,
        jobId: null,
        totalItems: 0,
      };
    }

    if (!targetLanguage.published) {
      return {
        created: false,
        reason: 'TARGET_LOCALE_NOT_PUBLISHED',
        targetLocale,
        jobId: null,
        totalItems: 0,
      };
    }

    const sourceLocale: string = shop.sourceLocale;
    const resourceType = input.resourceType.trim().toUpperCase();
    const automationKey = `SHOPIFY_CHANGE:${input.changeEventId}:${targetLocale}`;

    const existingAutomaticJob =
      await this.prisma.translationJob.findUnique({
        where: {
          automationKey,
        },

        select: {
          id: true,
          totalItems: true,
        },
      });

    if (existingAutomaticJob) {
      if (input.shopifyGatewayUrl) {
        await this.prisma.translationJob.update({
          where: {
            id: existingAutomaticJob.id,
          },
          data: {
            shopifyGatewayUrl: input.shopifyGatewayUrl,
          },
        });
      }

      return {
        created: false,
        reason: 'DUPLICATE_CHANGE_EVENT',
        targetLocale,
        jobId: existingAutomaticJob.id,
        totalItems: existingAutomaticJob.totalItems,
      };
    }

    const changeEvent =
      await this.prisma.translationChangeEvent.findFirst({
        where: {
          id: input.changeEventId,
          shopId: shop.id,
          resourceType,
          shopifyResourceId: input.shopifyResourceId,
          action: 'UPSERT',
        },

        select: {
          id: true,
        },
      });

    if (!changeEvent) {
      throw new NotFoundException(
        'Matching Shopify translation change event was not found.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await lockTranslationScope(tx, shop.id, targetLocale);

      // Re-check the unique automation event after acquiring the lock.
      // Two webhook deliveries can pass the initial fast-path check.
      const concurrentJob = await tx.translationJob.findUnique({
        where: { automationKey },
        select: { id: true, totalItems: true },
      });
      if (concurrentJob) {
        return {
          created: false,
          reason: 'DUPLICATE_CHANGE_EVENT',
          targetLocale,
          jobId: concurrentJob.id,
          totalItems: concurrentJob.totalItems,
        };
      }

      const states = (await tx.translationState.findMany({
        where: {
          targetLocale,

          status: {
            in: ['MISSING', 'OUTDATED'],
          },

          field: {
            sourceLocale,
            deletedAt: null,

            type: {
              not: 'URI',
            },

            resource: {
              shopId: shop.id,
              resourceType,
              shopifyResourceId: input.shopifyResourceId,
              deletedAt: null,
            },
          },
        },

        select: {
          status: true,

          field: {
            select: {
              id: true,
              sourceValue: true,
              sourceDigest: true,
            },
          },
        },

        orderBy: {
          updatedAt: 'asc',
        },
      })) as TranslationCandidateState[];

      if (states.length === 0) {
        return {
          created: false,
          reason: 'NO_ELIGIBLE_FIELDS',
          targetLocale,
          jobId: null,
          totalItems: 0,
        };
      }

      // Webhook-triggered creation uses the same active snapshot admission as
      // manual and scheduled creation, under the same shop/locale lock.
      const eligibleStates = await this.filterUnclaimedSnapshots(tx, shop.id, targetLocale, states);

      if (eligibleStates.length === 0) {
        return {
          created: false,
          reason: 'SOURCE_SNAPSHOT_ALREADY_JOBBED',
          targetLocale,
          jobId: null,
          totalItems: 0,
        };
      }

      const provider = shop.aiConfiguration?.translationProvider ?? null;

      /*
       * 10D safety: do not create an automatically executable job when
       * there is no primary translation provider snapshot. Otherwise the
       * BullMQ worker would deterministically fail and retry the same
       * configuration error. Manual jobs keep their existing behavior.
       */
      if (!provider) {
        return {
          created: false,
          reason: 'TRANSLATION_PROVIDER_NOT_CONFIGURED',
          targetLocale,
          jobId: null,
          totalItems: 0,
        };
      }

      const model = shop.aiConfiguration?.translationModel ?? null;
      const fallbackProvider =
        shop.aiConfiguration?.fallbackProvider ?? null;
      const fallbackModel =
        fallbackProvider === 'DEEPL'
          ? null
          : (shop.aiConfiguration?.fallbackModel ?? null);
      const reviewProvider = shop.aiConfiguration?.reviewProvider ?? null;
      const reviewModel = shop.aiConfiguration?.reviewModel ?? null;

      const job = await tx.translationJob.create({
        data: {
          shopId: shop.id,
          sourceLocale,
          targetLocale,
          status: 'QUEUED',
          origin: 'SHOPIFY_CHANGE',
          automationKey,
          changeEventId: changeEvent.id,
          automationStage: 'TRANSLATION',
          shopifyGatewayUrl: input.shopifyGatewayUrl ?? null,

          provider,
          model,
          fallbackProvider,
          fallbackModel,
          reviewProvider,
          reviewModel,

          totalItems: eligibleStates.length,

          items: {
            create: eligibleStates.map((state) => ({
              fieldId: state.field.id,
              sourceDigest: state.field.sourceDigest,
              sourceValue: state.field.sourceValue,
              status: 'PENDING',
              provider,
              model,
            })),
          },
        },

        select: {
          id: true,
          totalItems: true,
        },
      });

      return {
        created: true,
        reason: 'CREATED',
        targetLocale,
        jobId: job.id,
        totalItems: job.totalItems,
      };
    }, { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 30000 });
  }

  // Admission and read-only planning share identical active snapshot predicates.
  // PUBLISHED is only requested for the planner's historical display, never to block admission.
  private async findSnapshotClaims(tx: Prisma.TransactionClient, shopId: string, targetLocale: string,
    fieldIds: string[], includePublished = false): Promise<PlannerClaim[]> {
    if (!fieldIds.length) return [];
    const result: PlannerClaim[] = [];
    // Bound parameter counts for large catalogs.
    for (let offset = 0; offset < fieldIds.length; offset += 5000) {
      const batch = await tx.translationJobItem.findMany({
        where: { job: { shopId, targetLocale },
          status: { in: includePublished ? [...BLOCKING_TRANSLATION_ITEM_STATUSES, 'PUBLISHED'] : BLOCKING_TRANSLATION_ITEM_STATUSES },
          fieldId: { in: fieldIds.slice(offset, offset + 5000) } },
        select: { id: true, jobId: true, fieldId: true, sourceDigest: true, status: true },
      });
      for (const claim of batch) result.push(claim);
    }
    return result;
  }

  private async filterUnclaimedSnapshots<
    T extends { field: { id: string; sourceDigest: string } },
  >(
    tx: Prisma.TransactionClient,
    shopId: string,
    targetLocale: string,
    states: T[],
    preloaded?: PlannerClaim[],
  ): Promise<T[]> {
    if (states.length === 0) return states;
    const existing = preloaded ?? await this.findSnapshotClaims(tx, shopId, targetLocale, states.map(s => s.field.id));
    const claimed = new Set(existing.filter(item => BLOCKING_TRANSLATION_ITEM_STATUSES.includes(item.status as (typeof BLOCKING_TRANSLATION_ITEM_STATUSES)[number]))
      .map(item => snapshotKey(item.fieldId, item.sourceDigest)));
    return states.filter(state => !claimed.has(snapshotKey(state.field.id, state.field.sourceDigest)));
  }

  async findAll(shopifyDomain: string) {
    const shop = await this.prisma.shop.findUnique({
      where: {
        shopifyDomain,
      },

      select: {
        id: true,
      },
    });

    if (!shop) {
      throw new NotFoundException('Shop is not registered.');
    }

    // Lightweight identity for every job, not just the first page of detailed jobs.
    // Read only the title of each resource; never return its body/translation here.
    const jobs = await this.prisma.translationJob.findMany({
      where: { shopId: shop.id },
      orderBy: { createdAt: 'desc' },
      include: { items: { where: { field: { resource: { shopId: shop.id } } }, select: { field: { select: { resource: { select: {
        resourceType: true, shopifyResourceId: true,
        fields: { where: { key: 'title', deletedAt: null }, select: { sourceValue: true }, take: 1 },
      } } } } } } },
    });
    return jobs.map(({ items, ...job }) => {
      const resourceSummary = new Map<string, { resourceId: string; resourceType: string; title: string | null }>();
      for (const item of items) {
        const resource = item.field.resource;
        if (!resourceSummary.has(resource.shopifyResourceId)) resourceSummary.set(resource.shopifyResourceId, {
          resourceId: resource.shopifyResourceId, resourceType: resource.resourceType,
          title: resource.fields[0]?.sourceValue?.trim().slice(0, 300) || null,
        });
      }
      return { ...job, resourceSummary: [...resourceSummary.values()] };
    });
  }

  /** Server-side, tenant-scoped review queue. Never returns other shops' items. */
  async reviewQueue(
    shopifyDomain: string,
    query: { page?: string; limit?: string; locale?: string; resourceType?: string; status?: string; search?: string; sort?: string; attentionIds?: string; creationOrigin?: string },
  ) {
    const shop = await this.prisma.shop.findUnique({
      where: { shopifyDomain }, select: { id: true },
    });
    if (!shop) throw new NotFoundException('Shop is not registered.');

    const page = this.boundedInteger(query.page, 1, 1, 100000);
    const limit = this.boundedInteger(query.limit, 30, 1, 100);
    // ALL remains the actionable review queue; terminal states are available only
    // when explicitly requested for translation history / Shopify verification.
    const actionableStatuses = ['VALIDATED', 'NEEDS_REVIEW'] as const;
    const historyStatuses = ['APPROVED', 'PUBLISHED', 'REJECTED'] as const;
    const allowedStatuses = [...actionableStatuses, ...historyStatuses] as const;
    if (query.status && query.status !== 'ALL' && query.status !== 'PUBLICATION_ATTENTION' && !allowedStatuses.includes(query.status as (typeof allowedStatuses)[number])) {
      throw new BadRequestException('Invalid review status.');
    }
    const locale = query.locale && query.locale !== 'ALL' ? query.locale.trim() : undefined;
    const resourceType = query.resourceType && query.resourceType !== 'ALL' ? query.resourceType.trim().toUpperCase() : undefined;
    const search = query.search?.trim().slice(0, 200);
    if (query.creationOrigin && !['ALL','MANUAL','AUTOMATIC'].includes(query.creationOrigin)) throw new BadRequestException('Invalid creation origin.');
    const provenance: Prisma.TranslationJobWhereInput = query.creationOrigin==='AUTOMATIC'
      ? {OR:[{origin:'SHOPIFY_CHANGE'},{automationKey:{not:null}}]}
      : query.creationOrigin==='MANUAL' ? {origin:'MANUAL',automationKey:null} : {};
    const scopedWhere: Prisma.TranslationJobItemWhereInput = {
      job: { shopId: shop.id, ...(locale ? { targetLocale: locale } : {}),...provenance },
      ...(resourceType ? { field: { resource: { resourceType } } } : {}),
      ...(search ? {
        OR: [
          { id: search },
          { jobId: search },
          { sourceValue: { contains: search, mode: 'insensitive' } },
          { translatedValue: { contains: search, mode: 'insensitive' } },
          { approvedValue: { contains: search, mode: 'insensitive' } },
          { field: { key: { contains: search, mode: 'insensitive' } } },
          { field: { resource: { shopifyResourceId: { contains: search, mode: 'insensitive' } } } },
          { field: { resource: { fields: { some: { key: 'title', deletedAt: null, sourceValue: { contains: search, mode: 'insensitive' } } } } } },
        ],
      } : {}),
    };
    const attentionIds = (query.attentionIds ?? '').split(',').filter(id => /^[a-zA-Z0-9_-]{1,60}$/.test(id)).slice(0,100);
    const attentionWhere: Prisma.TranslationJobItemWhereInput = {
      ...scopedWhere, status: { in: ['APPROVED','PUBLISHED'] },
      AND: [{ OR: [
        { publicationDecision: { decision: { in: ['FAILED','IN_PROGRESS'] } } },
        { status: 'APPROVED', validationPassed: false },
        { status: 'APPROVED', field: { deletedAt: { not: null } } },
        { status: 'APPROVED', field: { resource: { deletedAt: { not: null } } } },
        { id: { in: attentionIds } },
      ] }],
    };
    const where: Prisma.TranslationJobItemWhereInput = query.status === 'PUBLICATION_ATTENTION' ? attentionWhere : {
      ...scopedWhere,
      status: { in: query.status && query.status !== 'ALL' ? [query.status as (typeof allowedStatuses)[number]] : [...actionableStatuses] },
    };
    if (query.sort && !['priority', 'recent'].includes(query.sort)) throw new BadRequestException('Invalid review sort.');
    // Counts use the same search, locale and resource scope but not the selected status or page.
    const [total, items, groups, attentionCount] = await this.prisma.$transaction([
      this.prisma.translationJobItem.count({ where }),
      this.prisma.translationJobItem.findMany({
        where,
        orderBy: query.sort === 'priority' ? [{ status: 'desc' }, { validationErrors: 'desc' }, { validationWarnings: 'desc' }, { aiReviewScore: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }] : [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          job: { select: { id: true, sourceLocale: true, targetLocale: true, status: true, createdAt: true, origin:true, automationKey:true } },
          approvalDecision: { select: { decision: true, reason: true, createdAt: true } },
          publicationDecision: { select: { decision: true, reason: true, updatedAt: true } },
          field: { select: {
            key: true, type: true, sourceLocale: true,
            resource: { select: { resourceType: true, shopifyResourceId: true,
              fields: { where: { key: 'title', deletedAt: null }, orderBy: { updatedAt: 'desc' }, take: 1, select: { sourceValue: true } },
            } },
          } },
        },
      }),
      this.prisma.translationJobItem.groupBy({
        by: ['status'], where: { ...scopedWhere, status: { in: [...allowedStatuses] } }, _count: { _all: true },
      }),
      this.prisma.translationJobItem.count({ where: attentionWhere }),
    ]);
    const counts: Record<string, number> = Object.fromEntries(allowedStatuses.map(status => [status, 0]));
    for (const group of groups) counts[group.status] = group._count._all;
    counts.PUBLICATION_ATTENTION = attentionCount;
    return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), counts };
  }

  async findOne(
    shopifyDomain: string,

    jobId: string,
  ) {
    const job = await this.prisma.translationJob.findFirst({
      where: {
        id: jobId,

        shop: {
          shopifyDomain,
        },
      },

      include: this.jobInclude(),
    });

    if (!job) {
      throw new NotFoundException('Translation job not found.');
    }

    return job;
  }

  async usageSummary(
    shopifyDomain: string,

    daysValue?: string,
  ) {
    const shop = await this.prisma.shop.findUnique({
      where: {
        shopifyDomain,
      },

      select: {
        id: true,
      },
    });

    if (!shop) {
      throw new NotFoundException('Shop is not registered.');
    }

    const days = this.boundedInteger(daysValue, 30, 1, 365);

    const from = new Date();

    from.setUTCDate(from.getUTCDate() - (days - 1));

    from.setUTCHours(0, 0, 0, 0);

    const events = await this.prisma.translationUsageEvent.findMany({
      where: {
        shopId: shop.id,

        createdAt: {
          gte: from,
        },
      },

      select: {
        stage: true,

        provider: true,

        model: true,

        success: true,

        usageKnown: true,

        billedCharacters: true,

        inputTokens: true,

        outputTokens: true,

        estimatedCostMicrousd: true,
        pricingVersion: true,

        createdAt: true,
      },

      orderBy: {
        createdAt: 'asc',
      },
    });

    type Bucket = {
      events: number;

      successfulEvents: number;

      failedEvents: number;

      usageUnknownEvents: number;

      billedCharacters: number;

      inputTokens: number;

      outputTokens: number;

      estimatedCostMicrousd: number;

      costedEvents: number;

      unpricedEvents: number;
      knownUsageUnpricedEvents: number;
      backfilledEvents: number;
    };

    const newBucket = (): Bucket => ({
      events: 0,

      successfulEvents: 0,

      failedEvents: 0,

      usageUnknownEvents: 0,

      billedCharacters: 0,

      inputTokens: 0,

      outputTokens: 0,

      estimatedCostMicrousd: 0,

      costedEvents: 0,

      unpricedEvents: 0,
      knownUsageUnpricedEvents: 0,
      backfilledEvents: 0,
    });

    const addEvent = (
      bucket: Bucket,

      event: (typeof events)[number],
    ) => {
      bucket.events += 1;

      if (event.success) {
        bucket.successfulEvents += 1;
      } else {
        bucket.failedEvents += 1;
      }

      if (!event.usageKnown) {
        bucket.usageUnknownEvents += 1;
      }

      bucket.billedCharacters += event.billedCharacters;

      bucket.inputTokens += event.inputTokens;

      bucket.outputTokens += event.outputTokens;

      if (event.estimatedCostMicrousd === null) {
        bucket.unpricedEvents += 1;
        if (event.usageKnown) bucket.knownUsageUnpricedEvents += 1;
      } else {
        bucket.costedEvents += 1;
        if (event.pricingVersion?.startsWith("backfill:")) bucket.backfilledEvents += 1;

        bucket.estimatedCostMicrousd += event.estimatedCostMicrousd;
      }
    };

    const totals = newBucket();

    const providerBuckets = new Map<string, Bucket>();

    const stageBuckets = new Map<string, Bucket>();

    const dailyBuckets = new Map<string, Bucket>();

    const monthlyBuckets = new Map<string, Bucket>();

    for (const event of events) {
      addEvent(totals, event);

      const providerKey = `${event.provider}:${event.model ?? '*'}`;

      const providerBucket = providerBuckets.get(providerKey) ?? newBucket();

      addEvent(providerBucket, event);

      providerBuckets.set(providerKey, providerBucket);

      const stageKey = event.stage;

      const stageBucket = stageBuckets.get(stageKey) ?? newBucket();

      addEvent(stageBucket, event);

      stageBuckets.set(stageKey, stageBucket);

      const iso = event.createdAt.toISOString();

      const dayKey = iso.slice(0, 10);

      const dayBucket = dailyBuckets.get(dayKey) ?? newBucket();

      addEvent(dayBucket, event);

      dailyBuckets.set(dayKey, dayBucket);

      const monthKey = iso.slice(0, 7);

      const monthBucket = monthlyBuckets.get(monthKey) ?? newBucket();

      addEvent(monthBucket, event);

      monthlyBuckets.set(monthKey, monthBucket);
    }

    const serializeBucket = (bucket: Bucket) => ({
      ...bucket,

      estimatedCostUsd: bucket.estimatedCostMicrousd / 1_000_000,
    });

    return {
      period: {
        days,

        from: from.toISOString(),

        to: new Date().toISOString(),
      },

      totals: serializeBucket(totals),
      modelObservations:modelObservations(events),

      byProvider: Array.from(providerBuckets.entries()).map(([key, bucket]) => {
        const separator = key.indexOf(':');

        return {
          provider: key.slice(0, separator),

          model:
            key.slice(separator + 1) === '*' ? null : key.slice(separator + 1),

          ...serializeBucket(bucket),
        };
      }),

      byStage: Array.from(stageBuckets.entries()).map(([stage, bucket]) => ({
        stage,

        ...serializeBucket(bucket),
      })),

      daily: Array.from(dailyBuckets.entries()).map(([date, bucket]) => ({
        date,

        ...serializeBucket(bucket),
      })),

      monthly: Array.from(monthlyBuckets.entries()).map(([month, bucket]) => ({
        month,

        ...serializeBucket(bucket),
      })),
    };
  }

  async usageEvents(
    shopifyDomain: string,

    limitValue?: string,
  ) {
    const shop = await this.prisma.shop.findUnique({
      where: {
        shopifyDomain,
      },

      select: {
        id: true,
      },
    });

    if (!shop) {
      throw new NotFoundException('Shop is not registered.');
    }

    const limit = this.boundedInteger(limitValue, 100, 1, 500);

    return this.prisma.translationUsageEvent.findMany({
      where: {
        shopId: shop.id,
      },

      orderBy: {
        createdAt: 'desc',
      },

      take: limit,
    });
  }

  async cancel(
    shopifyDomain: string,

    jobId: string,
  ) {
    const job = await this.findLifecycleJob(shopifyDomain, jobId);

    if (job.status === 'CANCELLED') {
      return this.findOne(shopifyDomain, jobId);
    }

    if (job.status !== 'QUEUED' && job.status !== 'RUNNING') {
      throw new BadRequestException(
        `Translation job cannot be cancelled from status "${job.status}".`,
      );
    }

    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.translationJob.updateMany({
        where: {
          id: job.id,

          status: {
            in: ['QUEUED', 'RUNNING'],
          },
        },

        data: {
          status: 'CANCELLED',

          completedAt: now,

          errorMessage: 'Cancelled by user.',
        },
      });

      if (cancelled.count !== 1) {
        return;
      }

      await tx.translationJobItem.updateMany({
        where: {
          jobId: job.id,

          status: 'GENERATING',
        },

        data: {
          status: 'PENDING',
        },
      });
    });

    return this.findOne(shopifyDomain, jobId);
  }

  async retryFailed(
    shopifyDomain: string,

    jobId: string,
  ) {
    const job = await this.findLifecycleJob(shopifyDomain, jobId);

    if (job.status !== 'FAILED' && job.status !== 'PARTIAL') {
      throw new BadRequestException(
        `Failed items cannot be retried from job status "${job.status}".`,
      );
    }

    const failedItems = job.items.filter((item) => item.status === 'FAILED');

    if (failedItems.length === 0) {
      throw new BadRequestException(
        'Translation job contains no failed items to retry.',
      );
    }

    const failedIds = failedItems.map((item) => item.id);

    const completedItems = job.items.filter((item) =>
      this.isTranslationCompletedStatus(item.status),
    ).length;

    await this.prisma.$transaction(async (tx) => {
      await tx.translationJobItem.updateMany({
        where: {
          id: {
            in: failedIds,
          },
        },

        data: {
          status: 'PENDING',

          translatedValue: null,

          generatedAt: null,

          validatedAt: null,

          validationPassed: null,

          validationErrors: 0,

          validationWarnings: 0,

          validationVersion: null,

          fallbackUsed: false,

          primaryErrorMessage: null,

          errorMessage: null,

          provider: job.provider,

          model: job.model,
        },
      });

      await tx.translationJob.update({
        where: {
          id: job.id,
        },

        data: {
          status: 'QUEUED',

          completedItems,

          failedItems: 0,

          completedAt: null,

          errorMessage: null,
        },
      });
    });

    return this.findOne(shopifyDomain, jobId);
  }

  async resume(
    shopifyDomain: string,

    jobId: string,
  ) {
    const job = await this.findLifecycleJob(shopifyDomain, jobId);

    if (job.status === 'QUEUED') {
      return this.findOne(shopifyDomain, jobId);
    }

    if (job.status !== 'CANCELLED' && job.status !== 'RUNNING') {
      throw new BadRequestException(
        `Translation job cannot be resumed from status "${job.status}".`,
      );
    }

    if (job.status === 'RUNNING') {
      const age = Date.now() - job.updatedAt.getTime();

      if (age < TranslationJobsService.STALE_RUNNING_MS) {
        const remainingSeconds = Math.ceil(
          (TranslationJobsService.STALE_RUNNING_MS - age) / 1000,
        );

        throw new BadRequestException(
          `Translation job is still active. Retry resume in approximately ${remainingSeconds} seconds if it remains stuck.`,
        );
      }
    }

    const completedItems = job.items.filter((item) =>
      this.isTranslationCompletedStatus(item.status),
    ).length;

    const failedItems = job.items.filter(
      (item) => item.status === 'FAILED',
    ).length;

    await this.prisma.$transaction(async (tx) => {
      await tx.translationJobItem.updateMany({
        where: {
          jobId: job.id,

          status: 'GENERATING',
        },

        data: {
          status: 'PENDING',

          errorMessage: null,
        },
      });

      await tx.translationJob.update({
        where: {
          id: job.id,
        },

        data: {
          status: 'QUEUED',

          completedItems,

          failedItems,

          completedAt: null,

          errorMessage: null,
        },
      });
    });

    return this.findOne(shopifyDomain, jobId);
  }

  private async findLifecycleJob(
    shopifyDomain: string,

    jobId: string,
  ) {
    const job = await this.prisma.translationJob.findFirst({
      where: {
        id: jobId,

        shop: {
          shopifyDomain,
        },
      },

      include: {
        items: {
          select: {
            id: true,

            status: true,
          },
        },
      },
    });

    if (!job) {
      throw new NotFoundException('Translation job not found.');
    }

    return job;
  }

  private isTranslationCompletedStatus(status: string) {
    return [
      'GENERATED',
      'VALIDATED',
      'NEEDS_REVIEW',
      'APPROVED',
      'REJECTED',
      'PUBLISHED',
    ].includes(status);
  }

  private boundedInteger(
    value: string | undefined,

    fallback: number,

    min: number,

    max: number,
  ) {
    if (value === undefined) {
      return fallback;
    }

    const parsed = Number(value);

    if (!Number.isInteger(parsed)) {
      throw new BadRequestException('Expected an integer query parameter.');
    }

    if (parsed < min || parsed > max) {
      throw new BadRequestException(
        `Query parameter must be between ${min} and ${max}.`,
      );
    }

    return parsed;
  }

  private jobInclude() {
    return {
      items: {
        include: {
          approvalDecision: {select:{decision:true,reason:true,createdAt:true}},
          publicationDecision: {select:{decision:true,reason:true,updatedAt:true}},
          field: {
            select: {
              key: true,

              type: true,

              sourceLocale: true,

              resource: {
                select: {
                  resourceType: true,

                  fields: { where: { key: 'title', deletedAt: null }, select: { sourceValue: true }, take: 1 },
                  shopifyResourceId: true,
                },
              },
            },
          },
        },

        orderBy: {
          createdAt: 'asc',
        },
      },
    } as const;
  }
}

type UsageObservation = {provider:string;model:string|null;stage:string;success:boolean;usageKnown:boolean;billedCharacters:number;inputTokens:number;outputTokens:number;estimatedCostMicrousd:number|null};
export function modelObservations(events:UsageObservation[]) {
  const groups=new Map<string,{provider:string;model:string|null;stage:string;calls:number;successes:number;samples:number;inputTokens:number;outputTokens:number;characters:number;pricedSamples:number;historicalMicrousd:number}>();
  for(const event of events){
    const provider=event.provider.toUpperCase(),model=event.model,stage=event.stage;
    const key=JSON.stringify([provider,model,stage]);
    const g=groups.get(key)??{provider,model,stage,calls:0,successes:0,samples:0,inputTokens:0,outputTokens:0,characters:0,pricedSamples:0,historicalMicrousd:0};
    g.calls++;
    if(event.success){
      g.successes++;
      if(event.usageKnown){
        g.samples++;g.inputTokens+=event.inputTokens;g.outputTokens+=event.outputTokens;g.characters+=event.billedCharacters;
        if(event.estimatedCostMicrousd!==null){g.pricedSamples++;g.historicalMicrousd+=event.estimatedCostMicrousd;}
      }
    }
    groups.set(key,g);
  }
  return [...groups.values()].sort((a,b)=>b.calls-a.calls||a.provider.localeCompare(b.provider)).map(g=>({
    provider:g.provider,model:g.model,stage:g.stage,calls:g.calls,successes:g.successes,samples:g.samples,
    meanInput:g.samples?g.inputTokens/g.samples:null,meanOutput:g.samples?g.outputTokens/g.samples:null,
    meanCharacters:g.samples?g.characters/g.samples:null,pricedSamples:g.pricedSamples,
    historicalMeanUsd:g.pricedSamples?g.historicalMicrousd/g.pricedSamples/1000000:null,
  }));
}

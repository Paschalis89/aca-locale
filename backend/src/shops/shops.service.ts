import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';

@Injectable()
export class ShopsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.shop.findMany({
      include: {
        settings: true,
        aiConfiguration: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  bootstrapAcaLocaleDev() {
    return this.prisma.shop.upsert({
      where: {
        shopifyDomain: 'aca-locale-dev-cfoxunuo.myshopify.com',
      },

      update: {
        name: 'ACA Locale Dev',

        status: 'ACTIVE',

        uninstalledAt: null,

        settings: {
          upsert: {
            create: {},
            update: {},
          },
        },

        aiConfiguration: {
          upsert: {
            create: {},
            update: {},
          },
        },
      },

      create: {
        shopifyDomain: 'aca-locale-dev-cfoxunuo.myshopify.com',

        name: 'ACA Locale Dev',

        sourceLocale: 'it',

        settings: {
          create: {},
        },

        aiConfiguration: {
          create: {},
        },
      },

      include: {
        settings: true,
        aiConfiguration: true,
      },
    });
  }

  ensureShop(shopifyDomain: string) {
    return this.prisma.shop.upsert({
      where: {
        shopifyDomain,
      },

      update: {},

      create: {
        shopifyDomain,

        settings: {
          create: {},
        },

        aiConfiguration: {
          create: {},
        },
      },

      include: {
        settings: true,
        aiConfiguration: true,
      },
    });
  }

  // 12A: only the existing human-review guard is editable. No global
  // automation switch, provider setting, job or Shopify mutation is exposed.
  async updateReviewSettings(shopifyDomain: string, body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof (body as { requireHumanReview?: unknown }).requireHumanReview !== 'boolean') {
      throw new BadRequestException('Only requireHumanReview (boolean) can be changed.');
    }
    const requireHumanReview = (body as { requireHumanReview: boolean }).requireHumanReview;
    return this.prisma.$transaction(async tx => {
      const shop = await tx.shop.findUnique({ where: { shopifyDomain }, include: { settings: true, automationPolicy: true } });
      if (!shop?.settings) throw new ConflictException('Shop settings unavailable.');
      const policy = shop.automationPolicy;
      if (!requireHumanReview) {
        if (shop.status !== 'ACTIVE' || !policy || policy.enabled || policy.mode !== 'DEEPL' || !policy.autoApprove || !policy.autoApproveStrict || !policy.approvalEnabledAt || policy.autoPublish || shop.settings.autoPublish || shop.settings.autoTranslate || (policy.lockedUntil && policy.lockedUntil > new Date())) {
          throw new ConflictException('Disable scheduling, save strict DeepL approval first, and keep global automatic translation/publication off.');
        }
        const [activeJobs, activeScans] = await Promise.all([
          tx.translationJob.count({ where: { shopId: shop.id, status: { in: ['QUEUED', 'RUNNING'] } } }),
          tx.automationRun.count({ where: { shopId: shop.id, status: 'RUNNING' } }),
        ]);
        if (activeJobs || activeScans) throw new ConflictException('Wait for active jobs and scans to finish before changing human review.');
      }
      // Repeat the safety predicates at the write. Restoring human review is
      // always allowed, even if the scheduler is on.
      const updated = await tx.shopSettings.updateMany({
        where: {
          shopId: shop.id,
          ...(requireHumanReview ? {} : {
            autoTranslate: false, autoPublish: false,
            shop: { is: { shopifyDomain, status: 'ACTIVE' as const, automationPolicy: { is: {
              enabled: false, mode: 'DEEPL', autoApprove: true, autoApproveStrict: true,
              autoPublish: false, approvalEnabledAt: { not: null },
              OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
            } } } },
          }),
        },
        data: { requireHumanReview },
      });
      if (updated.count !== 1) throw new ConflictException('Safety settings changed. Refresh and retry.');
      return { settings: await tx.shopSettings.findUniqueOrThrow({ where: { shopId: shop.id } }) };
    });
  }

  syncIdentity(
    shopifyDomain: string,
    identity: {
      id: string;
      name: string;
      currencyCode: string;
      ianaTimezone: string;

      primaryDomain: {
        host: string;
        url: string;
      };
    },
  ) {
    return this.prisma.shop.upsert({
      where: {
        shopifyDomain,
      },

      update: {
        shopifyShopId: identity.id,

        name: identity.name,

        currencyCode: identity.currencyCode,

        ianaTimezone: identity.ianaTimezone,

        primaryDomainHost: identity.primaryDomain.host,

        primaryDomainUrl: identity.primaryDomain.url,

        status: 'ACTIVE',

        uninstalledAt: null,
      },

      create: {
        shopifyDomain,

        shopifyShopId: identity.id,

        name: identity.name,

        currencyCode: identity.currencyCode,

        ianaTimezone: identity.ianaTimezone,

        primaryDomainHost: identity.primaryDomain.host,

        primaryDomainUrl: identity.primaryDomain.url,

        settings: {
          create: {},
        },

        aiConfiguration: {
          create: {},
        },
      },
    });
  }

  findConfiguration(shopifyDomain: string) {
    return this.prisma.shop.findUnique({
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

          orderBy: {
            language: {
              locale: 'asc',
            },
          },
        },

        markets: {
          orderBy: {
            name: 'asc',
          },
        },
      },
    });
  }
}

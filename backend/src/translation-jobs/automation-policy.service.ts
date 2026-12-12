import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

const ALLOWED = ['PRODUCT', 'COLLECTION', 'PAGE', 'BLOG', 'ARTICLE', 'THEME'] as const;
const DEFAULTS = { scope: 'SELECTED', resourceTypes: ['PRODUCT', 'COLLECTION'], mode: 'DETECT', intervalHours: 6, enabled: false, autoApprove: false, autoPublish: false, targetLocale: 'en' };

@Injectable()
export class AutomationPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  private async shopId(domain: string): Promise<string> {
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: domain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    return shop.id;
  }

  async get(domain: string) {
    const shopId = await this.shopId(domain);
    const policy = await this.prisma.automationPolicy.findUnique({ where: { shopId } });
    return { ...(policy ?? DEFAULTS), enabled: false, autoApprove: false, autoPublish: false, schedulerImplemented: false, persistenceEnabled: true, simulationKind: 'STORED_WEBHOOK_EVENTS_ONLY' };
  }

  async save(domain: string, value: unknown) {
    const shopId = await this.shopId(domain);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Invalid policy.');
    const v = value as Record<string, unknown>;
    if (v.scope !== 'ALL' && v.scope !== 'SELECTED') throw new BadRequestException('Invalid scope.');
    if (!Array.isArray(v.resourceTypes) || v.resourceTypes.length === 0 || v.resourceTypes.length > ALLOWED.length ||
      v.resourceTypes.some(x => typeof x !== 'string' || !ALLOWED.includes(x as typeof ALLOWED[number])) ||
      new Set(v.resourceTypes).size !== v.resourceTypes.length) throw new BadRequestException('Invalid resource types.');
    if (![6,12,24].includes(v.intervalHours as number)) throw new BadRequestException('Invalid interval.');
    if (v.mode !== 'DETECT' || v.enabled !== false || v.autoApprove !== false || v.autoPublish !== false) {
      throw new BadRequestException('Only disabled detection rules are supported. DeepL, scheduler, approval and publication remain locked.');
    }
    if (v.targetLocale !== 'en') throw new BadRequestException('Only en target locale is available in this release.');
    const data = {
      scope: v.scope, resourceTypes: v.resourceTypes as string[] as Prisma.InputJsonValue,
      mode: 'DETECT', intervalHours: v.intervalHours as number, enabled: false,
      autoApprove: false, autoPublish: false, targetLocale: 'en',
    };
    await this.prisma.automationPolicy.upsert({ where: { shopId }, create: { shopId, ...data }, update: data });
    return this.get(domain);
  }

  async simulate(domain: string) {
    const shopId = await this.shopId(domain);
    const policy = await this.prisma.automationPolicy.findUnique({ where: { shopId } });
    const scope = policy?.scope ?? DEFAULTS.scope;
    const types = (policy?.resourceTypes ?? DEFAULTS.resourceTypes) as string[];
    // Strictly bounded and shop-scoped. Does not call Shopify, providers or BullMQ.
    const events = await this.prisma.translationChangeEvent.findMany({
      where: { shopId, createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
      select: { resourceType: true }, orderBy: { createdAt: 'desc' }, take: 501,
    });
    const sample = events.slice(0, 500);
    const matching = sample.filter(e => scope === 'ALL' || types.includes(e.resourceType)).length;
    const created = await this.prisma.automationSimulation.create({ data: {
      shopId, scope, resourceTypes: types as Prisma.InputJsonValue,
      targetLocale: 'en', inspectedEvents: sample.length,
      matchingEvents: matching, truncated: events.length > 500,
    }});
    return { id: created.id, createdAt: created.createdAt, matchingEvents: matching, inspectedEvents: sample.length,
      truncated: events.length > 500, kind: 'STORED_WEBHOOK_EVENTS_ONLY', readOnly: true, jobsCreated: 0,
      externalShopifyRequests: 0, deeplRequests: 0, published: 0 };
  }

  async history(domain: string) {
    const shopId = await this.shopId(domain);
    return this.prisma.automationSimulation.findMany({ where: { shopId }, orderBy: { createdAt: 'desc' }, take: 20 });
  }
}

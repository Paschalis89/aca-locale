import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { parseThemeResourceId, themeCategory } from './theme-resource-identity.js';
import { manualBatchPublicSelect } from './theme-manual-batch.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { CreateThemeTranslationDraftDto } from './dto/create-theme-translation-draft.dto.js';

/**
 * R4.7B: Separate, non-executable draft storage.
 * No write in this service touches TranslationJob / TranslationJobItem or BullMQ.
 * A draft is NOT proof that fields are still valid for publishing. Future
 * execution must check current Shopify theme, keys, values and digest again.
 */
@Injectable()
export class ThemeTranslationDraftsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(shopDomain: string, dto: CreateThemeTranslationDraftDto) {
    const shop = await this.prisma.shop.findUnique({
      where: { shopifyDomain: shopDomain },
      include: { languages: { include: { language: true } } },
    });
    if (!shop) throw new NotFoundException('Shop not registered.');
    if (shop.sourceLocale !== 'it') throw new BadRequestException('Source locale must be it.');
    if (dto.targetLocale === 'it' || !shop.languages.some(l => l.language.locale === dto.targetLocale)) {
      throw new BadRequestException('Target locale is not configured for this shop.');
    }
    const identity = parseThemeResourceId(dto.resourceGid);
    const category = themeCategory(dto.resourceGid);
    if (!identity || !category || identity.themeId !== dto.themeId) {
      throw new BadRequestException('Theme/resource GID mismatch or unsupported theme resource.');
    }
    const keys = dto.selectedFields.map(f => f.key);
    if (new Set(keys).size !== keys.length ||
      dto.selectedFields.some(f => !f.key.trim() || !f.digest.trim())) {
      throw new BadRequestException('Duplicated or empty field keys/digests.');
    }
    // Client requests are never executable. Verified field snapshots are
    // collected by the Shopify-authenticated React Router gateway.
    try {
      return await this.prisma.themeTranslationDraft.create({
        data: {
          shopId: shop.id,
          themeId: dto.themeId,
          resourceGid: dto.resourceGid,
          resourceType: category,
          sourceLocale: 'it',
          targetLocale: dto.targetLocale,
          selectedFields: dto.selectedFields as unknown as Prisma.InputJsonValue,
          status: 'DRAFT',
        },
        select: { id: true, themeId: true, resourceGid: true, resourceType: true,
          sourceLocale: true, targetLocale: true, selectedFields: true,
          status: true, createdAt: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // A single canonical draft per resource and locale: append only new keys.
        // Never overwrite an existing proposal, publication, or archived draft.
        const existing = await this.prisma.themeTranslationDraft.findFirst({
          where: { shopId: shop.id, resourceGid: dto.resourceGid, targetLocale: dto.targetLocale },
        });
        if (!existing || existing.themeId !== dto.themeId || existing.resourceType !== category ||
            !['DRAFT','PARTIAL_REVIEW','NEEDS_REVIEW','APPROVED','PUBLISHED'].includes(existing.status) ||
            !Array.isArray(existing.selectedFields)) {
          throw new ConflictException('Existing draft is unavailable; no changes made.');
        }
        const archive = await this.prisma.translationWorkspaceEvent.findFirst({
          where: { shopId: shop.id, kind: 'THEME', workId: existing.id, action: { in: ['ARCHIVE','RESTORE'] } },
          orderBy: { id: 'desc' },
        });
        if (archive?.action === 'ARCHIVE') throw new ConflictException('Restore the archived draft before adding fields.');
        const fields = existing.selectedFields;
        if (fields.some(f => !f || typeof f !== 'object' || Array.isArray(f) ||
          typeof f.key !== 'string' || typeof f.digest !== 'string' || f.publicationClaim ||
          keys.includes(f.key)) || fields.length + keys.length > 1000) {
          throw new ConflictException('Fields already assigned, draft locked, or 1000-field limit reached.');
        }
        const updated = await this.prisma.themeTranslationDraft.updateMany({
          where: { id: existing.id, shopId: shop.id, updatedAt: existing.updatedAt, status: existing.status },
          data: { status: 'PARTIAL_REVIEW', selectedFields: [...fields, ...dto.selectedFields] as unknown as Prisma.InputJsonValue },
        });
        if (updated.count !== 1) throw new ConflictException('Draft changed. Refresh availability.');
        return { ...existing, status: 'PARTIAL_REVIEW', selectedFields: [...fields, ...dto.selectedFields] };

      }
      throw error;
    }
  }

  async get(shopDomain: string, id: string) {
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    const draft = await this.prisma.themeTranslationDraft.findFirst({ where: { shopId: shop.id, id }, include:{manualBatch:{select:manualBatchPublicSelect}} });
    if (!draft) throw new NotFoundException('Draft not found.');
    return draft;
  }

  async index(shopDomain: string, themeId: string, locale: string) {
    if (!/^[1-9][0-9]{0,19}$/.test(themeId) || !/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale) || locale === 'it')
      throw new BadRequestException('Invalid theme or locale.');
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    const rows = await this.prisma.themeTranslationDraft.findMany({
      where: { shopId: shop.id, themeId, targetLocale: locale },
      select: { id: true, resourceGid: true, status: true, selectedFields: true }, take: 1001,
    });
    if (rows.length > 1000) throw new ConflictException('Too many theme drafts; coverage cannot be calculated safely.');
    const events = await this.prisma.translationWorkspaceEvent.findMany({
      where: { shopId: shop.id, kind: 'THEME', workId: { in: rows.map(r => r.id) }, action: { in: ['ARCHIVE','RESTORE'] } },
      orderBy: { id: 'desc' }, distinct: ['workId'], select: { workId: true, action: true },
    });
    return rows.map(row => {
      if (!Array.isArray(row.selectedFields)) throw new ConflictException('Invalid theme draft fields.');
      const fields = row.selectedFields.map(f => {
        if (!f || typeof f !== 'object' || Array.isArray(f) || typeof f.key !== 'string') throw new ConflictException('Invalid theme draft field.');
        return { key: f.key, status: typeof f.itemStatus === 'string' ? f.itemStatus : 'PENDING' };
      });
      return { id: row.id, resourceGid: row.resourceGid, status: row.status,
        archived: events.find(e => e.workId === row.id)?.action === 'ARCHIVE', fields };
    });
  }

  async list(shopDomain: string) {
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: shopDomain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    // Include previously archived/restored drafts even if they fall outside
    // the recent 100. Otherwise users could lose access to their own archive.
    const managed = await this.prisma.translationWorkspaceEvent.findMany({
      where: { shopId: shop.id, kind: 'THEME', action: { in: ['ARCHIVE','RESTORE'] } },
      distinct: ['workId'], select: { workId: true },
    });
    const select = { id: true, themeId: true, resourceGid: true, resourceType: true,
      sourceLocale: true, targetLocale: true, selectedFields: true, status: true, createdAt: true, manualBatch:{select:manualBatchPublicSelect} } as const;
    const recent = await this.prisma.themeTranslationDraft.findMany({
      where: { shopId: shop.id }, select,
      orderBy: { createdAt: 'desc' }, take: 1000,
    });
    const recentIds = new Set(recent.map(row=>row.id));
    const olderIds = managed.map(row=>row.workId).filter(id=>!recentIds.has(id));
    if (!olderIds.length) return recent;
    const older = await this.prisma.themeTranslationDraft.findMany({
      where: { shopId: shop.id, id: { in: olderIds } }, select,
      orderBy: { createdAt: 'desc' },
    });
    return [...recent,...older].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime());
  }
}

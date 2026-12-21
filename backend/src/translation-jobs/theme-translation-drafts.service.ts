import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
    const resourceMatch = /^gid:\/\/shopify\/OnlineStoreThemeJsonTemplate\/([A-Za-z0-9][A-Za-z0-9_.+-]*)\?theme_id=([1-9][0-9]*)$/.exec(dto.resourceGid);
    if (!resourceMatch || resourceMatch[2] !== dto.themeId) {
      throw new BadRequestException('Theme/template GID mismatch or unsupported theme resource.');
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
          resourceType: 'ONLINE_STORE_THEME_JSON_TEMPLATE',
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
        throw new ConflictException({ code: 'THEME_DRAFT_ALREADY_EXISTS',
          message: 'A draft for this theme resource and locale already exists; no changes were made.' });
      }
      throw error;
    }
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
      sourceLocale: true, targetLocale: true, selectedFields: true, status: true, createdAt: true } as const;
    const recent = await this.prisma.themeTranslationDraft.findMany({
      where: { shopId: shop.id }, select,
      orderBy: { createdAt: 'desc' }, take: 100,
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

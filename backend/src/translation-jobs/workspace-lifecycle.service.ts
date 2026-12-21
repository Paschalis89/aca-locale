import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { lockTranslationScope } from '../translation-coordination/translation-scope-lock.js';
import type { ShopifyAuthContext } from '../shopify-auth/shopify-auth.types.js';

type Kind = 'STANDARD' | 'THEME';
type Decision = 'ARCHIVE' | 'RESTORE' | 'DISCARD';
const terminal = ['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'];
const draftIdle = ['DRAFT', 'PARTIAL_REVIEW', 'NEEDS_REVIEW', 'APPROVED', 'PUBLISHED'];
const candidate = ['VALIDATED', 'NEEDS_REVIEW'] as const;
const themeCandidate = ['NEEDS_REVIEW', 'VALIDATION_FAILED', 'FAILED'];
const archiveActions = ['ARCHIVE', 'RESTORE'];

@Injectable()
export class WorkspaceLifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  private async shop(domain: string) {
    const shop = await this.prisma.shop.findUnique({ where: { shopifyDomain: domain }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not registered.');
    return shop;
  }

  async list(domain: string) {
    const shop = await this.shop(domain);
    const [latest, events, grouped] = await this.prisma.$transaction([
      this.prisma.translationWorkspaceEvent.findMany({
        where: { shopId: shop.id, action: { in: archiveActions } },
        orderBy: { id: 'desc' }, distinct: ['kind', 'workId'],
        select: { kind: true, workId: true, action: true, createdAt: true },
      }),
      this.prisma.translationWorkspaceEvent.findMany({
        where: { shopId: shop.id }, orderBy: { id: 'desc' }, take: 50,
      }),
      this.prisma.translationJobItem.groupBy({
        by: ['jobId','status'], where: { job: { shopId: shop.id } }, _count: { _all: true },
      }),
    ], { isolationLevel: 'RepeatableRead' });
    const counts: Record<string, Record<string, number>> = {};
    for (const row of grouped) (counts[row.jobId] ??= {})[row.status] = row._count._all;
    return { archived: latest.filter(row => row.action === 'ARCHIVE'), events, counts };
  }

  async act(auth: ShopifyAuthContext, input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid workspace action.');
    const { kind, workId, action, field, note } = input as Record<string, unknown>;
    if ((kind !== 'STANDARD' && kind !== 'THEME') ||
        typeof workId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(workId) ||
        (action !== 'ARCHIVE' && action !== 'RESTORE' && action !== 'DISCARD') ||
        (action === 'DISCARD' && (typeof field !== 'string' || !field.trim() || field.length > 1000)) ||
        (note !== undefined && (typeof note !== 'string' || note.length > 5000))) {
      throw new BadRequestException('Invalid workspace action.');
    }
    const shop = await this.shop(auth.shopDomain);
    const target = kind as Kind;
    const decision = action as Decision;
    const reason = typeof note === 'string' && note.trim() ? note.trim() : null;
    return this.prisma.$transaction(async tx => {
      // Only local workspace operations are serialized by this lock. It never
      // changes a job, automation policy, publication state or a Shopify resource.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${shop.id}), hashtext(${'workspace:'+target+':'+workId}))`;
      const work = target === 'STANDARD'
        ? await tx.translationJob.findFirst({ where: { id: workId, shopId: shop.id }, select: { id: true, status: true, targetLocale: true } })
        : await tx.themeTranslationDraft.findFirst({ where: { id: workId, shopId: shop.id }, select: { id: true, status: true, targetLocale: true } });
      if (!work) throw new NotFoundException('Work not found.');
      if (decision !== 'DISCARD') {
        if (decision === 'ARCHIVE' && !(target === 'STANDARD' ? terminal : draftIdle).includes(work.status)) {
          throw new ConflictException('Work is still running.');
        }
        const previous = await tx.translationWorkspaceEvent.findFirst({
          where: { shopId: shop.id, kind: target, workId, action: { in: archiveActions } },
          orderBy: { id: 'desc' },
        });
        if ((previous?.action === 'ARCHIVE') === (decision === 'ARCHIVE')) return { changed: false };
      } else if (target === 'STANDARD') {
        // Preserve the published/approved snapshot. A concurrent approval,
        // AI-review claim or another discard must win or lose atomically.
        await lockTranslationScope(tx, shop.id, work.targetLocale);
        const item = await tx.translationJobItem.findFirst({
          where: { id: field as string, jobId: workId, job: { shopId: shop.id } },
          select: { id: true, status: true, approvedAt: true, publishedAt: true, aiReviewErrorMessage: true, updatedAt: true },
        });
        if (!item) throw new NotFoundException('Proposal not found.');
        if (item.status === 'REJECTED') return { changed: false };
        if (!terminal.includes(work.status) || !candidate.some(status => status === item.status) ||
            item.approvedAt || item.publishedAt || item.aiReviewErrorMessage === 'AI_REVIEW_IN_PROGRESS') {
          throw new ConflictException('Only unapproved, unpublished proposals outside active processing can be discarded.');
        }
        const updated = await tx.translationJobItem.updateMany({
          where: { id: item.id, jobId: workId, job: { shopId: shop.id, status: { in: ['COMPLETED','PARTIAL','FAILED','CANCELLED'] } },
            status: { in: [...candidate] }, approvedAt: null, publishedAt: null, updatedAt: item.updatedAt,
            OR: [{ aiReviewErrorMessage: null }, { aiReviewErrorMessage: { not: 'AI_REVIEW_IN_PROGRESS' } }] },
          data: { status: 'REJECTED', approvedValue: null, humanReviewedAt: new Date(), humanReviewNote: reason ?? 'Proposal discarded from workspace.' },
        });
        if (updated.count !== 1) throw new ConflictException('Proposal changed. Refresh and retry.');
      } else {
        const draft = await tx.themeTranslationDraft.findFirst({
          where: { id: workId, shopId: shop.id }, select: { status: true, selectedFields: true, updatedAt: true },
        });
        if (!draft || !Array.isArray(draft.selectedFields)) throw new ConflictException('Draft unavailable.');
        if (!draftIdle.includes(draft.status)) throw new ConflictException('Draft is being translated.');
        const fields = draft.selectedFields as Array<Record<string, Prisma.JsonValue>>;
        const item = fields.find(row => row && row.key === field);
        if (!item) throw new NotFoundException('Proposal not found.');
        if (item.itemStatus === 'DISCARDED') return { changed: false };
        if (typeof item.itemStatus !== 'string' || !themeCandidate.includes(item.itemStatus) || item.approvedAt || item.publishedAt) {
          throw new ConflictException('Only unapproved, unpublished theme proposals can be discarded.');
        }
        const updatedFields = fields.map(row => row === item
          ? { ...row, itemStatus: 'DISCARDED', reviewedAt: new Date().toISOString(), discardNote: reason } : row);
        // Keep underlying text, digest, validation and provider history.
        const hasPending = updatedFields.some(row => !['NEEDS_REVIEW','APPROVED','PUBLISHED','DISCARDED'].includes(String(row.itemStatus ?? '')));
        const updated = await tx.themeTranslationDraft.updateMany({
          where: { id: workId, shopId: shop.id, updatedAt: draft.updatedAt, status: draft.status },
          data: { selectedFields: updatedFields as Prisma.InputJsonValue, status: hasPending ? 'PARTIAL_REVIEW' : 'NEEDS_REVIEW' },
        });
        if (updated.count !== 1) throw new ConflictException('Draft changed. Refresh and retry.');
      }
      const event = await tx.translationWorkspaceEvent.create({
        data: { shopId: shop.id, kind: target, workId, action: decision,
          field: decision === 'DISCARD' ? field as string : null,
          actorId: auth.userId ?? null, note: reason },
      });
      return { changed: true, event };
    });
  }
}

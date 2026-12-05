import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { recordChanges } from '../common/utils/audit.util';
import { isThreadOpen } from '@/lib/inventory/comments';

export interface InventoryCommentView {
  id: number;
  body: string;
  createdAt: string;
  author: { id: number; email: string };
}

export interface InventoryCommentThread {
  comments: InventoryCommentView[];
  resolvedAt: string | null;
  resolvedBy: string | null;
  open: boolean;
}

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Comment threads on inventory rows. A manager flags what they may not change
 * (a delivery that differs from the order) for the admin reviewing the day.
 * Comments never change a figure and are never edited or deleted, so neither
 * a verified branch-day nor a stock lock blocks them.
 */
@Injectable()
export class InventoryCommentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The row, scoped to the caller's branch: another branch's row is 404, never 403. */
  private async row(db: Db, inventoryId: number, branchId?: number) {
    const row = await db.inventory.findFirst({
      where: { id: inventoryId, deletedAt: null, ...(branchId != null ? { branchId } : {}) },
    });
    if (!row) throw new NotFoundException('Inventory record not found');
    return row;
  }

  private async thread(db: Db, row: { id: number; commentsResolvedAt: Date | null; commentsResolvedById: number | null }) {
    const comments = await db.inventoryComment.findMany({
      where: { inventoryId: row.id },
      orderBy: { createdAt: 'asc' },
      include: { author: { select: { id: true, email: true } } },
    });
    const resolver = row.commentsResolvedById
      ? await db.user.findUnique({ where: { id: row.commentsResolvedById }, select: { email: true } })
      : null;
    return {
      comments: comments.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        author: { id: c.author.id, email: c.author.email },
      })),
      resolvedAt: row.commentsResolvedAt?.toISOString() ?? null,
      resolvedBy: resolver?.email ?? null,
      open: isThreadOpen(comments.at(-1)?.createdAt ?? null, row.commentsResolvedAt),
    } satisfies InventoryCommentThread;
  }

  async list(inventoryId: number, branchId?: number): Promise<InventoryCommentThread> {
    return this.thread(this.prisma, await this.row(this.prisma, inventoryId, branchId));
  }

  async create(inventoryId: number, body: string, userId: number, branchId?: number): Promise<InventoryCommentView> {
    await this.row(this.prisma, inventoryId, branchId);
    const c = await this.prisma.inventoryComment.create({
      data: { inventoryId, authorId: userId, body: body.trim() },
      include: { author: { select: { id: true, email: true } } },
    });
    return { id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), author: { id: c.author.id, email: c.author.email } };
  }

  async resolve(inventoryId: number, userId: number, branchId?: number): Promise<InventoryCommentThread> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.row(tx, inventoryId, branchId);
      const latest = await tx.inventoryComment.findFirst({
        where: { inventoryId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (!isThreadOpen(latest?.createdAt ?? null, before.commentsResolvedAt)) {
        throw new ConflictException('There are no open comments on this row.');
      }
      // Up to the newest comment read here, not "now": one posted while the
      // admin was reading (or racing this transaction) stays open.
      const after = await tx.inventory.update({
        where: { id: inventoryId },
        data: { commentsResolvedAt: latest!.createdAt, commentsResolvedById: userId },
      });
      await recordChanges(tx, [{ entity: 'Inventory', entityId: inventoryId, before, after }], userId);
      return this.thread(tx, after);
    });
  }

  /** Comment count and open state for each row of a sheet, in one grouped query. */
  async countsFor(inventoryIds: number[]): Promise<Map<number, { commentCount: number; openComments: boolean }>> {
    const out = new Map(inventoryIds.map((id) => [id, { commentCount: 0, openComments: false }]));
    if (inventoryIds.length === 0) return out;
    const groups = await this.prisma.inventoryComment.groupBy({
      by: ['inventoryId'],
      where: { inventoryId: { in: inventoryIds } },
      _count: { _all: true },
      _max: { createdAt: true },
    });
    if (groups.length === 0) return out;
    const rows = await this.prisma.inventory.findMany({
      where: { id: { in: groups.map((g) => g.inventoryId) } },
      select: { id: true, commentsResolvedAt: true },
    });
    const resolvedAt = new Map(rows.map((r) => [r.id, r.commentsResolvedAt]));
    for (const g of groups) {
      out.set(g.inventoryId, {
        commentCount: g._count._all,
        openComments: isThreadOpen(g._max.createdAt, resolvedAt.get(g.inventoryId) ?? null),
      });
    }
    return out;
  }
}

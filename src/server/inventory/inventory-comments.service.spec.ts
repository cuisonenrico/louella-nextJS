import { ConflictException, NotFoundException } from '@nestjs/common';
import { InventoryCommentsService } from './inventory-comments.service';

const t = (h: number) => new Date(`2026-12-05T0${h}:00:00.000Z`);

describe('InventoryCommentsService', () => {
  let prisma: Record<string, any>;
  let service: InventoryCommentsService;
  let row: Record<string, unknown> | null;
  let comments: { id: number; body: string; createdAt: Date; authorId: number; author: { id: number; email: string } }[];

  beforeEach(() => {
    row = { id: 9, branchId: 3, deletedAt: null, commentsResolvedAt: null, commentsResolvedById: null };
    comments = [];
    prisma = {
      inventory: {
        findFirst: jest.fn(({ where }) =>
          Promise.resolve(row && (where.branchId == null || where.branchId === row.branchId) ? row : null),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(({ data }) => Promise.resolve((row = { ...row!, ...data }))),
      },
      inventoryComment: {
        findMany: jest.fn(() => Promise.resolve(comments)),
        findFirst: jest.fn(() => Promise.resolve(comments.at(-1) ?? null)),
        create: jest.fn(({ data }) => {
          const c = { id: comments.length + 1, createdAt: t(5), author: { id: data.authorId, email: 'm@x' }, ...data };
          comments.push(c);
          return Promise.resolve(c);
        }),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ email: 'admin@x' }) },
      auditEvent: { createMany: jest.fn() },
      $executeRaw: jest.fn(),
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
    };
    service = new InventoryCommentsService(prisma as never);
  });

  it('stores a trimmed comment from the author', async () => {
    await service.create(9, '  only 20 arrived  ', 7, 3);
    expect(prisma.inventoryComment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { inventoryId: 9, authorId: 7, body: 'only 20 arrived' } }),
    );
  });

  it('404s a row in another branch, so its existence is not revealed', async () => {
    await expect(service.create(9, 'x', 7, 4)).rejects.toThrow(NotFoundException);
    await expect(service.list(9, 4)).rejects.toThrow(NotFoundException);
  });

  it('reports an unresolved thread as open', async () => {
    await service.create(9, 'short', 7, 3);
    const thread = await service.list(9, 3);
    expect(thread.open).toBe(true);
    expect(thread.comments[0]).toMatchObject({ body: 'short', author: { id: 7, email: 'm@x' } });
  });

  it('resolves an open thread and records it', async () => {
    await service.create(9, 'short', 7, 3);
    const thread = await service.resolve(9, 1);
    expect(prisma.inventory.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ commentsResolvedById: 1 }) }),
    );
    expect(thread.open).toBe(false);
    expect(prisma.auditEvent.createMany).toHaveBeenCalled();
  });

  it('resolves up to the newest comment it read, so a later one stays open', async () => {
    await service.create(9, 'short', 7, 3);
    await service.resolve(9, 1);
    expect(prisma.inventory.update.mock.calls[0][0].data.commentsResolvedAt).toEqual(t(5));
  });

  it('refuses to resolve when nothing is open', async () => {
    await expect(service.resolve(9, 1)).rejects.toThrow(ConflictException);
  });

  it('reopens on a comment after the resolve', async () => {
    comments.push({ id: 1, body: 'a', createdAt: t(6), authorId: 7, author: { id: 7, email: 'm@x' } });
    row!.commentsResolvedAt = t(4);
    expect((await service.list(9, 3)).open).toBe(true);
  });

  it('counts every row of a sheet with one grouped query', async () => {
    prisma.inventoryComment.groupBy.mockResolvedValue([
      { inventoryId: 9, _count: { _all: 2 }, _max: { createdAt: t(5) } },
      { inventoryId: 10, _count: { _all: 1 }, _max: { createdAt: t(2) } },
    ]);
    prisma.inventory.findMany.mockResolvedValue([
      { id: 9, commentsResolvedAt: null },
      { id: 10, commentsResolvedAt: t(3) },
    ]);
    const counts = await service.countsFor([9, 10, 11]);
    expect(prisma.inventoryComment.groupBy).toHaveBeenCalledTimes(1);
    expect(counts.get(9)).toEqual({ commentCount: 2, openComments: true });
    expect(counts.get(10)).toEqual({ commentCount: 1, openComments: false });
    expect(counts.get(11)).toEqual({ commentCount: 0, openComments: false });
  });
});

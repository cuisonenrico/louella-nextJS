import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ROLE_DEFAULTS, type RoleName } from '@/lib/rbac/features';
import { RolesGuard } from '../common/guards/roles.guard';
import { FeatureGuard } from '../common/guards/feature.guard';
import { createValidationPipe } from '../common/pipes/validation-pipe.factory';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryWorkbookService } from './inventory-workbook.service';
import { InventoryCommentsService } from './inventory-comments.service';

/** Comment endpoints through real guards, BranchGuard and the app's validation pipe. */
async function bootAs(role: RoleName, branchId: number | null) {
  const comments = {
    list: jest.fn().mockResolvedValue({ comments: [], resolvedAt: null, resolvedBy: null, open: false }),
    create: jest.fn().mockResolvedValue({ id: 1 }),
    resolve: jest.fn().mockResolvedValue({ open: false }),
    countsFor: jest.fn().mockResolvedValue(new Map([[9, { commentCount: 2, openComments: true }]])),
  };
  const inventory = { findByDate: jest.fn().mockResolvedValue([{ id: 9, productId: 1 }]) };
  const moduleRef = await Test.createTestingModule({
    controllers: [InventoryController],
    providers: [
      { provide: InventoryService, useValue: inventory },
      { provide: InventoryWorkbookService, useValue: {} },
      { provide: InventoryCommentsService, useValue: comments },
      { provide: APP_GUARD, useClass: RolesGuard },
      { provide: APP_GUARD, useClass: FeatureGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = { id: 7, role, branchId, permissions: [...ROLE_DEFAULTS[role]] };
    next();
  });
  app.useGlobalPipes(createValidationPipe());
  await app.init();
  return { app, comments };
}

describe('inventory comments over HTTP', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('lets a branch manager comment on their own branch’s row', async () => {
    const b = await bootAs('MANAGER', 3);
    app = b.app;
    await request(app.getHttpServer()).post('/inventory/9/comments').send({ body: 'only 20 arrived' }).expect(201);
    expect(b.comments.create).toHaveBeenCalledWith(9, 'only 20 arrived', 7, 3);
  });

  it('scopes a manager’s read to their branch and refuses another', async () => {
    const b = await bootAs('MANAGER', 3);
    app = b.app;
    await request(app.getHttpServer()).get('/inventory/9/comments').expect(200);
    expect(b.comments.list).toHaveBeenCalledWith(9, 3);
    await request(app.getHttpServer()).get('/inventory/9/comments?branchId=5').expect(403);
  });

  it('refuses an empty or whitespace-only comment, and one over 500 characters', async () => {
    const b = await bootAs('MANAGER', 3);
    app = b.app;
    for (const body of ['', '   ', 'x'.repeat(501)]) {
      await request(app.getHttpServer()).post('/inventory/9/comments').send({ body }).expect(400);
    }
    expect(b.comments.create).not.toHaveBeenCalled();
  });

  it('lets only an admin resolve', async () => {
    const m = await bootAs('MANAGER', 3);
    app = m.app;
    await request(app.getHttpServer()).post('/inventory/9/comments/resolve').expect(403);
    await app.close();
    const a = await bootAs('ADMIN', null);
    app = a.app;
    await request(app.getHttpServer()).post('/inventory/9/comments/resolve').expect(201);
    expect(a.comments.resolve).toHaveBeenCalledWith(9, 7, undefined);
  });

  it('keeps a viewer from commenting', async () => {
    const b = await bootAs('VIEWER', null);
    app = b.app;
    await request(app.getHttpServer()).post('/inventory/9/comments').send({ body: 'x' }).expect(403);
  });

  it('puts each row’s comment count and open state on the day sheet', async () => {
    const b = await bootAs('MANAGER', 3);
    app = b.app;
    const res = await request(app.getHttpServer()).get('/inventory/branch/3/date?date=2026-12-05').expect(200);
    expect(res.body).toEqual([{ id: 9, productId: 1, commentCount: 2, openComments: true }]);
    expect(b.comments.countsFor).toHaveBeenCalledWith([9]);
  });
});

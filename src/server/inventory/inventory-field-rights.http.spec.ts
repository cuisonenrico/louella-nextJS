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

/**
 * Per-field rights are judged in the service against the stored row, so the
 * one thing the HTTP layer must get right is handing the caller's effective
 * permissions to every inventory writer. A writer that dropped them would
 * skip the check entirely.
 */
async function bootAs(role: RoleName) {
  const service = {
    create: jest.fn().mockResolvedValue({ id: 1 }),
    createBulk: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue({ id: 1 }),
    updateBulk: jest.fn().mockResolvedValue({ updated: 0 }),
  };
  const moduleRef = await Test.createTestingModule({
    controllers: [InventoryController],
    providers: [
      { provide: InventoryService, useValue: service },
      { provide: InventoryWorkbookService, useValue: {} },
      { provide: InventoryCommentsService, useValue: {} },
      { provide: APP_GUARD, useClass: RolesGuard },
      { provide: APP_GUARD, useClass: FeatureGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  const permissions = [...ROLE_DEFAULTS[role]];
  app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = { id: 9, role, branchId: role === 'MANAGER' ? 3 : null, permissions };
    next();
  });
  app.useGlobalPipes(createValidationPipe());
  await app.init();
  return { app, service, permissions };
}

describe('inventory writers pass the caller’s permissions (HTTP)', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  const entry = { branchId: 3, productId: 7, date: '2026-12-05', quantity: 0, delivery: 0, reject: 0 };

  // Unscoped caller: BranchGuard stamps branchId into a manager's body, which
  // UpdateInventoryDto rejects (pre-existing; the sheet saves via /bulk).
  it('PATCH /inventory/:id', async () => {
    const b = await bootAs('INVENTORY');
    app = b.app;
    await request(app.getHttpServer()).patch('/inventory/5').send({ delivery: 2 }).expect(200);
    expect(b.service.update.mock.calls[0][4]).toEqual(b.permissions);
  });

  it('PATCH /inventory/bulk', async () => {
    const b = await bootAs('MANAGER');
    app = b.app;
    await request(app.getHttpServer()).patch('/inventory/bulk').send([{ id: 5, leftover: 2 }]).expect(200);
    expect(b.service.updateBulk.mock.calls[0][3]).toEqual(b.permissions);
  });

  it('POST /inventory', async () => {
    const b = await bootAs('MANAGER');
    app = b.app;
    await request(app.getHttpServer()).post('/inventory').send(entry).expect(201);
    expect(b.service.create.mock.calls[0][2]).toEqual(b.permissions);
  });

  it('POST /inventory/bulk', async () => {
    const b = await bootAs('INVENTORY');
    app = b.app;
    await request(app.getHttpServer()).post('/inventory/bulk').send([entry]).expect(201);
    expect(b.service.createBulk.mock.calls[0][2]).toEqual(b.permissions);
  });
});

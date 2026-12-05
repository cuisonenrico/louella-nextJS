import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { InventorySheetSettingsService } from './inventory-sheet-settings.service';
import { UpdateInventorySheetSettingsDto } from './dto/update-inventory-sheet-settings.dto';

describe('InventorySheetSettingsService', () => {
  let prisma: Record<string, any>;
  let service: InventorySheetSettingsService;
  const updatedAt = new Date('2026-12-05T02:00:00.000Z');

  beforeEach(() => {
    prisma = {
      inventorySheetSettings: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation(({ update }) => Promise.resolve({ id: 1, updatedAt, ...update })),
      },
      auditEvent: { createMany: jest.fn() },
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
    };
    service = new InventorySheetSettingsService(prisma as never);
  });

  it('shows every column when nothing has been saved', async () => {
    await expect(service.get()).resolves.toEqual({ hiddenColumns: [], updatedAt: null });
  });

  it('reads the saved hidden columns', async () => {
    prisma.inventorySheetSettings.findUnique.mockResolvedValue({ id: 1, hiddenColumns: ['stockPeso'], updatedAt });
    await expect(service.get()).resolves.toEqual({ hiddenColumns: ['stockPeso'], updatedAt: updatedAt.toISOString() });
  });

  it('saves the hidden columns once each, in sheet order, and records who changed them', async () => {
    const view = await service.update(['revenue', 'stockPeso', 'stockPeso'], 7);
    expect(prisma.inventorySheetSettings.upsert).toHaveBeenCalledWith({
      where: { id: 1 },
      update: { hiddenColumns: ['stockPeso', 'revenue'], updatedById: 7 },
      create: { id: 1, hiddenColumns: ['stockPeso', 'revenue'], updatedById: 7 },
    });
    expect(view).toEqual({ hiddenColumns: ['stockPeso', 'revenue'], updatedAt: updatedAt.toISOString() });
    expect(prisma.auditEvent.createMany).toHaveBeenCalled();
  });
});

describe('UpdateInventorySheetSettingsDto', () => {
  const errors = (hiddenColumns: unknown) =>
    validate(plainToInstance(UpdateInventorySheetSettingsDto, { hiddenColumns }));

  it('accepts hideable columns', async () => {
    expect(await errors(['prevLeftover', 'deliveryPeso', 'sold'])).toHaveLength(0);
  });

  it('refuses the typed counts, which are always shown', async () => {
    for (const col of ['delivery', 'leftover', 'reject', 'product']) {
      expect(await errors([col])).not.toHaveLength(0);
    }
  });

  it('refuses an unknown column', async () => {
    expect(await errors(['bogus'])).not.toHaveLength(0);
  });
});

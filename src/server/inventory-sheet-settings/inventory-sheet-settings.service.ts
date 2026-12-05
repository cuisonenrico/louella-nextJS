import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { recordChanges } from '../common/utils/audit.util';
import { normalizeHiddenColumns, type SheetColumnId } from '@/lib/inventory/sheetColumns';

export interface InventorySheetSettingsView {
  hiddenColumns: SheetColumnId[];
  updatedAt: string | null;
}

/**
 * Which inventory sheet columns everyone sees. A singleton (id 1), like
 * PayrollSettings; no row means every column is shown. Presentation only:
 * hiding a column changes no figure and no permission.
 */
@Injectable()
export class InventorySheetSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<InventorySheetSettingsView> {
    const row = await this.prisma.inventorySheetSettings.findUnique({ where: { id: 1 } });
    return {
      hiddenColumns: normalizeHiddenColumns(row?.hiddenColumns ?? []),
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  update(hidden: readonly SheetColumnId[], userId: number): Promise<InventorySheetSettingsView> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.inventorySheetSettings.findUnique({ where: { id: 1 } });
      const data = { hiddenColumns: normalizeHiddenColumns(hidden), updatedById: userId };
      const after = await tx.inventorySheetSettings.upsert({
        where: { id: 1 },
        update: data,
        create: { id: 1, ...data },
      });
      await recordChanges(tx, [{ entity: 'InventorySheetSettings', entityId: 1, before, after }], userId);
      return { hiddenColumns: data.hiddenColumns, updatedAt: after.updatedAt.toISOString() };
    });
  }
}

import { Body, Controller, Get, Put } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RequireFeature } from '../common/decorators/require-feature.decorator';
import { InventorySheetSettingsService } from './inventory-sheet-settings.service';
import { UpdateInventorySheetSettingsDto } from './dto/update-inventory-sheet-settings.dto';

/**
 * Read by every sheet (any authenticated user, so no class-level feature
 * key); written from Settings → Inventory sheet by admins only.
 */
@Controller('inventory-sheet-settings')
export class InventorySheetSettingsController {
  constructor(private readonly settings: InventorySheetSettingsService) {}

  @Get()
  get() {
    return this.settings.get();
  }

  @Put()
  @RequireFeature('inventory-sheet-settings')
  @Roles(UserRole.ADMIN)
  update(@Body() dto: UpdateInventorySheetSettingsDto, @CurrentUser() user: { id: number }) {
    return this.settings.update(dto.hiddenColumns, user.id);
  }
}

import { Module } from '@nestjs/common';
import { InventorySheetSettingsController } from './inventory-sheet-settings.controller';
import { InventorySheetSettingsService } from './inventory-sheet-settings.service';

@Module({
  controllers: [InventorySheetSettingsController],
  providers: [InventorySheetSettingsService],
})
export class InventorySheetSettingsModule {}

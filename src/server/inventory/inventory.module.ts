import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryWorkbookService } from './inventory-workbook.service';
import { InventoryCommentsService } from './inventory-comments.service';

@Module({
  controllers: [InventoryController],
  providers: [InventoryService, InventoryWorkbookService, InventoryCommentsService],
  exports: [InventoryService],
})
export class InventoryModule {}

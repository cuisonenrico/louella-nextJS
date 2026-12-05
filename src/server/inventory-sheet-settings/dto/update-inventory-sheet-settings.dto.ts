import { ArrayMaxSize, IsArray, IsIn } from 'class-validator';
import { SHEET_COLUMNS, type SheetColumnId } from '@/lib/inventory/sheetColumns';

export class UpdateInventorySheetSettingsDto {
  /** Columns hidden for everyone. Delivery, Leftover and Reject are not hideable. */
  @IsArray()
  @ArrayMaxSize(SHEET_COLUMNS.length * 2)
  @IsIn(SHEET_COLUMNS, { each: true })
  hiddenColumns!: SheetColumnId[];
}

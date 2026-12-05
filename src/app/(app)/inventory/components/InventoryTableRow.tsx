import { Fragment, type ReactNode } from 'react';
import { Settings2 } from 'lucide-react';
import type { Inventory, Product } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TableCell, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { SheetInput } from '@/components/sheet/SheetInput';
import CommentsButton from '@/components/inventory/CommentsButton';
import { SHEET_CELL as CELL } from '@/components/sheet/styles';
import { rowFigures } from '@/lib/inventory/rowFigures';
import type { SheetColumn } from '@/lib/inventory/sheetColumns';

type EditableField = 'delivery' | 'leftover' | 'reject';

interface InventoryTableRowProps {
  inv: Inventory;
  product: Product | undefined;
  pending: Partial<Inventory> | undefined;
  isEditable: boolean;
  editableFields: ReadonlySet<EditableField>;
  /** The visible columns, in order (visibleSheetColumns). */
  columns: readonly SheetColumn[];
  isRange: boolean;
  canAdjust: boolean;
  productById: Map<number, Product>;
  onAdjustmentsOpen: (inventory: Inventory) => void;
  onCellChange: (invId: number, field: EditableField, value: number) => void;
  getInputId: (invId: number, field: EditableField) => string;
  /** Move focus to the same field one row away (+1 down, -1 up). */
  onMoveInColumn: (invId: number, field: EditableField, dir: 1 | -1) => void;
  /** Move focus to the next/previous editable cell in linear order; returns whether it moved. */
  onMoveLinear: (currentInputId: string, dir: 1 | -1) => boolean;
}

export function InventoryTableRow({
  inv,
  product,
  pending,
  isEditable,
  editableFields,
  columns,
  isRange,
  canAdjust,
  onAdjustmentsOpen,
  onCellChange,
  getInputId,
  onMoveInColumn,
  onMoveLinear,
}: InventoryTableRowProps) {
  // Nobody has counted this day's leftover: the server derives the close from
  // the stock on hand and books nothing as sold, so the sheet does the same
  // while a delivery or reject is being typed. Typing a leftover counts it.
  const f = rowFigures(inv, pending, product);
  const { uncounted, adjSum, totalStock, sold, revenue, stockValue } = f;
  // Delivery ₱ / Leftover ₱ / Reject ₱: the count at the same price as Stock ₱. View only.
  const pesoCell = (value: number, muted = false) => (
    <TableCell className={cn(CELL, 'px-2 text-right tabular-nums', muted && 'italic text-muted-foreground')}>
      ₱{value.toLocaleString()}
    </TableCell>
  );
  const effectiveInv = { ...inv, ...pending, leftover: f.leftover, reject: f.reject, delivery: f.delivery };
  const hasPending = !!pending;

  const editCell = (field: EditableField) => (
    <SheetInput
      id={getInputId(inv.id, field)}
      value={pending?.[field] ?? effectiveInv[field]}
      onValueChange={(value) => onCellChange(inv.id, field, value)}
      onColumnMove={(dir) => onMoveInColumn(inv.id, field, dir)}
      onLinearMove={(dir) => onMoveLinear(getInputId(inv.id, field), dir)}
    />
  );

  const numberCell = (field: EditableField) => (
    <TableCell
      className={cn(CELL, 'p-0', field === 'leftover' && uncounted && 'italic text-muted-foreground')}
      title={field === 'leftover' && uncounted ? 'Not counted yet — enter the leftover to count this day' : undefined}
    >
      {isEditable && editableFields.has(field) ? editCell(field) : <div className="px-2 text-right tabular-nums">{effectiveInv[field]}</div>}
    </TableCell>
  );

  // One cell per column; the parent decides which columns show and in what order.
  const cells: Record<SheetColumn, ReactNode> = {
    // Frozen identity column, mirroring ProductionSheet. The cell needs a
    // solid background that tracks the row tint — a transparent sticky cell
    // shows the columns scrolling under it.
    product: (
      <TableCell
        className={cn(CELL, 'sticky left-0 z-10 px-2 font-medium', hasPending ? 'bg-amber-50' : 'bg-background')}
      >
        <div className="flex items-center justify-between gap-1">
          <span>{product?.name ?? `Product #${inv.productId}`}</span>
          {/* Counts come with the single branch-day sheet only; elsewhere they'd be a guess. */}
          {inv.commentCount !== undefined ? (
            <CommentsButton
              inventoryId={inv.id}
              productName={product?.name ?? `Product #${inv.productId}`}
              count={inv.commentCount}
              open={inv.openComments ?? false}
            />
          ) : null}
        </div>
      </TableCell>
    ),
    prevLeftover: (
      <TableCell className={cn(CELL, 'px-2 text-right tabular-nums text-muted-foreground')}>{inv.quantity}</TableCell>
    ),
    delivery: numberCell('delivery'),
    deliveryPeso: pesoCell(f.deliveryValue),
    adjustments: (
      <TableCell className={cn(CELL, 'px-2')}>
        <div className="flex items-center justify-center gap-1">
          {(inv.adjustments ?? []).length > 0 && (
            <span
              className={cn(
                'text-xs font-bold tabular-nums',
                adjSum > 0 ? 'text-green-600' : adjSum < 0 ? 'text-red-600' : 'text-muted-foreground',
              )}
            >
              {adjSum > 0 ? `+${adjSum}` : adjSum}
            </span>
          )}
          {!isRange && canAdjust && (
            <Tooltip>
              <TooltipTrigger asChild>
                {/* size-*, not h-/w-: the icon size's md:size-10 would survive and
                    stretch this 32px sheet row to ~51px. */}
                <Button variant="ghost" size="icon" className="size-7 md:size-6" onClick={() => onAdjustmentsOpen(inv)}>
                  <Settings2 className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Manage adjustments</TooltipContent>
            </Tooltip>
          )}
        </div>
      </TableCell>
    ),
    totalStock: (
      <TableCell className={cn(CELL, 'px-2 text-right font-semibold tabular-nums text-primary')}>{totalStock}</TableCell>
    ),
    stockPeso: <TableCell className={cn(CELL, 'px-2 text-right tabular-nums')}>₱{stockValue.toLocaleString()}</TableCell>,
    leftover: numberCell('leftover'),
    leftoverPeso: pesoCell(f.leftoverValue, uncounted),
    reject: numberCell('reject'),
    rejectPeso: pesoCell(f.rejectValue),
    sold: (
      <TableCell className={cn(CELL, 'px-2 text-center')}>
        {f.equipment ? (
          // Equipment is not sold: a drop in the count is missing (charged to the drawer), a rise is found.
          <Badge
            variant={sold !== 0 ? 'default' : 'secondary'}
            className={sold > 0 ? 'bg-red-500 text-white' : sold < 0 ? 'bg-green-500' : ''}
          >
            {sold > 0 ? `${sold} missing` : sold < 0 ? `${-sold} found` : '0'}
          </Badge>
        ) : (
          // Negative sold = more leftover/reject than stock: a typo to fix, so it shows red.
          <Badge
            variant={sold !== 0 ? 'default' : 'secondary'}
            className={sold > 0 ? 'bg-green-500' : sold < 0 ? 'bg-red-500 text-white' : ''}
          >
            {sold}
          </Badge>
        )}
      </TableCell>
    ),
    revenue: (
      <TableCell className={cn(CELL, 'px-2 text-right')}>
        <span className={cn('font-semibold tabular-nums', revenue > 0 ? 'text-green-600' : 'text-muted-foreground')}>
          ₱{revenue.toLocaleString()}
        </span>
      </TableCell>
    ),
  };

  return (
    <TableRow className={hasPending ? 'bg-amber-50/50' : ''}>
      {columns.map((c) => (
        <Fragment key={c}>{cells[c]}</Fragment>
      ))}
    </TableRow>
  );
}

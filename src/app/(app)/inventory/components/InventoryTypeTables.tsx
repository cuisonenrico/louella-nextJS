import { Fragment, useCallback, useMemo, type ReactNode } from 'react';
import type { Inventory, Product, ProductType } from '@/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useSheetNavigation } from '@/components/sheet/useSheetNavigation';
import { SHEET_BANNER, SHEET_CONTAINER, SHEET_HEAD, SHEET_TABLE } from '@/components/sheet/styles';
import { rowFigures } from '@/lib/inventory/rowFigures';
import { InventoryTableRow } from './InventoryTableRow';
import {
  SHEET_COLUMN_LABELS,
  visibleSheetColumns,
  type SheetColumn,
  type SheetColumnId,
} from '@/lib/inventory/sheetColumns';

const PRODUCT_TYPE_ORDER: ProductType[] = ['BREAD', 'CAKE', 'SPECIAL', 'MISCELLANEOUS'];
const TYPE_LABELS: Record<ProductType, string> = {
  BREAD: 'Bread',
  CAKE: 'Cake',
  SPECIAL: 'Special',
  MISCELLANEOUS: 'Miscellaneous',
};
const EDITABLE_FIELDS = ['delivery', 'leftover', 'reject'] as const;
type EditableField = (typeof EDITABLE_FIELDS)[number];
/** The view-only peso columns beside Delivery, Leftover and Reject (single day only, like Stock ₱). */
const PESO_HEAD = 'text-right w-[100px] whitespace-nowrap';
const HEAD_LABEL: Record<SheetColumn, string> = {
  product: 'Product',
  delivery: 'Delivery',
  leftover: 'Leftover',
  reject: 'Reject',
  ...SHEET_COLUMN_LABELS,
};
const HEAD_CLASS: Record<SheetColumn, string> = {
  product: 'sticky left-0 z-30 text-left min-w-[120px]',
  prevLeftover: 'text-right w-[100px]',
  delivery: 'text-right w-[90px]',
  deliveryPeso: PESO_HEAD,
  adjustments: 'text-center w-[110px]',
  totalStock: 'text-right w-[100px]',
  stockPeso: 'text-right w-[100px]',
  leftover: 'text-right w-[90px]',
  leftoverPeso: PESO_HEAD,
  reject: 'text-right w-[80px]',
  rejectPeso: PESO_HEAD,
  sold: 'text-center w-[80px]',
  revenue: 'text-right w-[110px]',
};

interface InventoryTypeTablesProps {
  rowsByType: Map<ProductType, Inventory[]>;
  productById: Map<number, Product>;
  pendingUpdates: Map<number, Partial<Inventory>>;
  isRange: boolean;
  isEditable: boolean;
  /** The counts this user may type (`inventory-history:edit-*`); the rest show as text. */
  editableFields: ReadonlySet<EditableField>;
  /** Columns an admin hid for everyone (Settings → Inventory sheet). */
  hiddenColumns: ReadonlySet<SheetColumnId>;
  hasBranchFilter: boolean;
  canAdjust: boolean;
  /** `inventory-history:revenue` — branch managers do not get it by default. */
  showRevenue: boolean;
  onAdjustmentsOpen: (inventory: Inventory) => void;
  onCellChange: (invId: number, field: 'delivery' | 'leftover' | 'reject', value: number) => void;
}

export default function InventoryTypeTables({
  rowsByType,
  productById,
  pendingUpdates,
  isRange,
  isEditable,
  editableFields,
  hiddenColumns,
  hasBranchFilter,
  canAdjust,
  showRevenue,
  onAdjustmentsOpen,
  onCellChange,
}: InventoryTypeTablesProps) {
  // Row order spans every type group, so the cursor flows straight through
  // the section banners as if it were one continuous sheet.
  const orderedRowIds = useMemo(
    () => PRODUCT_TYPE_ORDER.flatMap((type) => (rowsByType.get(type) ?? []).map((row) => row.id)),
    [rowsByType],
  );

  const getInputId = useCallback(
    (invId: number, field: EditableField) => `inventory-input-${invId}-${field}`,
    [],
  );

  // The cursor only visits cells that are inputs.
  const navFields = useMemo(() => EDITABLE_FIELDS.filter((f) => editableFields.has(f)), [editableFields]);
  const { moveInColumn, moveLinear } = useSheetNavigation(orderedRowIds, navFields, getInputId);

  const columns = useMemo(
    () => visibleSheetColumns({ isRange, hasBranchFilter, showRevenue, hidden: hiddenColumns }),
    [isRange, hasBranchFilter, showRevenue, hiddenColumns],
  );

  // No wrapping: with the peso columns the sheet is wider than a laptop or tablet, so it
  // scrolls sideways under the frozen Product column instead of squashing rows to two lines.
  return (
    <Table containerClassName={SHEET_CONTAINER} className={cn(SHEET_TABLE, 'whitespace-nowrap')}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((c) => (
            <TableHead key={c} className={cn(SHEET_HEAD, HEAD_CLASS[c])}>
              {HEAD_LABEL[c]}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {PRODUCT_TYPE_ORDER.map((type) => {
          const typeRows = rowsByType.get(type) ?? [];
          if (typeRows.length === 0) return null;

          return (
            <Fragment key={type}>
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length} className={SHEET_BANNER}>
                  {TYPE_LABELS[type]}
                </TableCell>
              </TableRow>
              {typeRows.map((inv) => (
                <InventoryTableRow
                  key={inv.id}
                  inv={inv}
                  product={productById.get(inv.productId)}
                  pending={pendingUpdates.get(inv.id)}
                  isEditable={isEditable}
                  editableFields={editableFields}
                  columns={columns}
                  isRange={isRange}
                  canAdjust={canAdjust}
                  productById={productById}
                  onAdjustmentsOpen={onAdjustmentsOpen}
                  onCellChange={onCellChange}
                  getInputId={getInputId}
                  onMoveInColumn={moveInColumn}
                  onMoveLinear={moveLinear}
                />
              ))}
              <SubtotalRow
                label={TYPE_LABELS[type]}
                rows={typeRows}
                productById={productById}
                pendingUpdates={pendingUpdates}
                columns={columns}
              />
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** Ruled like the sheet, but taller and set off by a thick rule above. */
const SUBTOTAL_CELL = 'h-10 p-0 border-t-2 border-t-primary border-b-2 border-b-border border-r border-border last:border-r-0';

/**
 * A category's sold, revenue and the delivery / leftover / reject pesos, summed
 * from the same per-row figures the rows show (unsaved edits included), so the
 * subtotal always matches what is above it.
 */
function SubtotalRow({
  label,
  rows,
  productById,
  pendingUpdates,
  columns,
}: {
  label: string;
  rows: Inventory[];
  productById: Map<number, Product>;
  pendingUpdates: Map<number, Partial<Inventory>>;
  columns: readonly SheetColumn[];
}) {
  let sold = 0;
  const cents = { revenue: 0, delivery: 0, leftover: 0, reject: 0 };
  for (const inv of rows) {
    const f = rowFigures(inv, pendingUpdates.get(inv.id), productById.get(inv.productId));
    sold += f.sold;
    cents.revenue += Math.round(f.revenue * 100);
    cents.delivery += Math.round(f.deliveryValue * 100);
    cents.leftover += Math.round(f.leftoverValue * 100);
    cents.reject += Math.round(f.rejectValue * 100);
  }
  const revenue = cents.revenue / 100;
  const peso = (key: string, c: number) => (
    <TableCell key={key} className={cn(SUBTOTAL_CELL, 'px-2 text-right font-bold tabular-nums')}>₱{(c / 100).toLocaleString()}</TableCell>
  );
  const totals: Partial<Record<SheetColumn, ReactNode>> = {
    product: (
      <TableCell key="product" className={cn(SUBTOTAL_CELL, 'sticky left-0 z-10 bg-accent px-2 text-left text-xs font-bold uppercase tracking-wider')}>
        {label} subtotal
      </TableCell>
    ),
    deliveryPeso: peso('deliveryPeso', cents.delivery),
    leftoverPeso: peso('leftoverPeso', cents.leftover),
    rejectPeso: peso('rejectPeso', cents.reject),
    sold: (
      <TableCell key="sold" className={cn(SUBTOTAL_CELL, 'px-2 text-center')}>
        <Badge
          variant={sold !== 0 ? 'default' : 'secondary'}
          className={cn('px-2.5 text-sm font-bold tabular-nums', sold > 0 ? 'bg-green-600' : sold < 0 ? 'bg-red-600 text-white' : '')}
        >
          {sold}
        </Badge>
      </TableCell>
    ),
    revenue: (
      <TableCell key="revenue" className={cn(SUBTOTAL_CELL, 'px-2 text-right text-base font-bold tabular-nums', revenue < 0 && 'text-red-600')}>
        ₱{revenue.toLocaleString()}
      </TableCell>
    ),
  };

  // Columns with no total merge into one blank cell per run, as on the paper sheet.
  const cells: ReactNode[] = [];
  let blankRun = 0;
  const flush = (at: number) => {
    if (blankRun > 0) cells.push(<TableCell key={`blank-${at}`} colSpan={blankRun} className={SUBTOTAL_CELL} />);
    blankRun = 0;
  };
  columns.forEach((c, i) => {
    const cell = totals[c];
    if (cell) {
      flush(i);
      cells.push(cell);
    } else {
      blankRun += 1;
    }
  });
  flush(columns.length);

  return <TableRow className="bg-accent text-accent-foreground hover:bg-accent">{cells}</TableRow>;
}

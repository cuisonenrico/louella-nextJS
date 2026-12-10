/**
 * The inventory sheet columns an admin may hide (Settings → Inventory sheet).
 *
 * One layout for everyone. Product, Delivery, Leftover and Reject are always
 * shown: they are what people type, and who may type each is a permission
 * (inventory-history:edit-*), not a layout choice. Shared by the API, the
 * settings page and the sheet; import-free like the rest of src/lib.
 *
 * Stored as the *hidden* list, so a column added here later shows by default.
 */
export const SHEET_COLUMNS = [
  'prevLeftover',
  'deliveryPeso',
  'adjustments',
  'totalStock',
  'stockPeso',
  'leftoverPeso',
  'rejectPeso',
  'sold',
  'revenue',
] as const;

export type SheetColumnId = (typeof SHEET_COLUMNS)[number];

export const SHEET_COLUMN_LABELS: Record<SheetColumnId, string> = {
  prevLeftover: 'Prev. Leftover',
  deliveryPeso: 'Delivery ₱',
  adjustments: 'Pull In / Out',
  totalStock: 'Total Stock',
  stockPeso: 'Stock ₱',
  leftoverPeso: 'Leftover ₱',
  rejectPeso: 'Reject ₱',
  sold: 'Sold',
  revenue: 'Revenue',
};

/** Deduplicated, unknown ids dropped, in sheet order. */
export function normalizeHiddenColumns(ids: readonly string[]): SheetColumnId[] {
  const set = new Set(ids);
  return SHEET_COLUMNS.filter((c) => set.has(c));
}

/** Every sheet column, in order: the hideable ones plus the four always shown. */
export type SheetColumn = 'product' | 'delivery' | 'leftover' | 'reject' | SheetColumnId;

const SHEET_ORDER: readonly SheetColumn[] = [
  'product',
  'prevLeftover',
  'delivery',
  'deliveryPeso',
  'adjustments',
  'totalStock',
  'stockPeso',
  'leftover',
  'leftoverPeso',
  'reject',
  'rejectPeso',
  'sold',
  'revenue',
];

/** Columns that only make sense for a single day (an opening, a stock on hand, a price). */
const SINGLE_DAY: ReadonlySet<SheetColumn> = new Set([
  'prevLeftover',
  'deliveryPeso',
  'totalStock',
  'stockPeso',
  'leftoverPeso',
  'rejectPeso',
]);

/**
 * The columns the sheet shows, in order. The header, every row and the
 * subtotal render from this one list, so they cannot fall out of step.
 * The admin's choice can only remove a column, never bring one back that the
 * view rules (range, branch, revenue permission) leave out.
 */
export function visibleSheetColumns(opts: {
  isRange: boolean;
  hasBranchFilter: boolean;
  showRevenue: boolean;
  hidden: ReadonlySet<SheetColumnId>;
}): SheetColumn[] {
  return SHEET_ORDER.filter((c) => {
    if (opts.isRange && SINGLE_DAY.has(c)) return false;
    if (c === 'adjustments' && !opts.hasBranchFilter) return false;
    if (c === 'revenue' && !opts.showRevenue) return false;
    return !opts.hidden.has(c as SheetColumnId);
  });
}

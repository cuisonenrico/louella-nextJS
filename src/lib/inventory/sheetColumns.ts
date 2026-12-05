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
  adjustments: 'Adjustments',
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

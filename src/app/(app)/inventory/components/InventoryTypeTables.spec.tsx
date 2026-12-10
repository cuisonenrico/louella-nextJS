import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Inventory, Product, ProductType } from '@/types';
import { TooltipProvider } from '@/components/ui/tooltip';
import InventoryTypeTables from './InventoryTypeTables';
import { SHEET_COLUMNS, type SheetColumnId } from '@/lib/inventory/sheetColumns';

const product = { id: 1, name: 'Pandesal', type: 'BREAD', price: 4, sortOrder: 0, isActive: true } as Product;
const row: Inventory = {
  id: 9, branchId: 1, productId: 1, createdById: null, quantity: 10, delivery: 30, leftover: 5, reject: 1,
  date: '2026-10-16', notes: null, createdAt: '', updatedAt: '', adjustments: [], effectivePrice: 4,
  leftoverCountedAt: '2026-10-16T10:00:00Z',
};

function renderTables(opts: {
  isRange?: boolean;
  showRevenue: boolean;
  isEditable?: boolean;
  editableFields?: ReadonlySet<'delivery' | 'leftover' | 'reject'>;
  hidden?: SheetColumnId[];
  hasBranchFilter?: boolean;
}) {
  render(
    <TooltipProvider>
      <InventoryTypeTables
        rowsByType={new Map<ProductType, Inventory[]>([['BREAD', [row]]])}
        productById={new Map([[1, product]])}
        pendingUpdates={new Map()}
        isRange={opts.isRange ?? false}
        isEditable={opts.isEditable ?? false}
        editableFields={opts.editableFields ?? new Set(['delivery', 'leftover', 'reject'])}
        hiddenColumns={new Set(opts.hidden ?? [])}
        hasBranchFilter={opts.hasBranchFilter ?? true}
        canAdjust={false}
        showRevenue={opts.showRevenue}
        onAdjustmentsOpen={vi.fn()}
        onCellChange={vi.fn()}
      />
    </TooltipProvider>,
  );
  return screen.getAllByRole('columnheader').map((h) => h.textContent?.trim());
}

describe('InventoryTypeTables columns', () => {
  it('shows each count with its pesos beside it, Stock ₱ after Total Stock, and Revenue when allowed', () => {
    expect(renderTables({ showRevenue: true })).toEqual([
      'Product', 'Prev. Leftover', 'Delivery', 'Delivery ₱', 'Pull In / Out', 'Total Stock', 'Stock ₱',
      'Leftover', 'Leftover ₱', 'Reject', 'Reject ₱', 'Sold', 'Revenue',
    ]);
  });

  it('drops Revenue without the revenue permission', () => {
    expect(renderTables({ showRevenue: false })).toEqual([
      'Product', 'Prev. Leftover', 'Delivery', 'Delivery ₱', 'Pull In / Out', 'Total Stock', 'Stock ₱',
      'Leftover', 'Leftover ₱', 'Reject', 'Reject ₱', 'Sold',
    ]);
  });

  it('has no on-hand columns in range mode', () => {
    const headers = renderTables({ isRange: true, showRevenue: true });
    expect(headers).not.toContain('Total Stock');
    expect(headers).not.toContain('Stock ₱');
    expect(headers).not.toContain('Delivery ₱');
  });

  it('prices delivery, leftover and reject at the row price, and subtotals them', () => {
    const headers = renderTables({ showRevenue: true });
    const cells = (name: RegExp) =>
      within(screen.getByRole('row', { name })).getAllByRole('cell').map((c) => c.textContent?.trim());
    const at = (row: (string | undefined)[], header: string) => row[headers.indexOf(header)];
    const r = cells(/Pandesal/);
    // 30 delivered, 5 left, 1 rejected, at ₱4
    expect(at(r, 'Delivery ₱')).toBe('₱120');
    expect(at(r, 'Leftover ₱')).toBe('₱20');
    expect(at(r, 'Reject ₱')).toBe('₱4');
    const sub = screen.getByRole('row', { name: /Bread subtotal/ });
    for (const v of ['₱120', '₱20', '₱4']) expect(within(sub).getByText(v)).toBeInTheDocument();
  });

  it('prices the stock on hand', () => {
    renderTables({ showRevenue: false });
    const r = screen.getByRole('row', { name: /Pandesal/ });
    // on hand = 10 + 30 = 40, at ₱4
    expect(within(r).getByText('₱160')).toBeInTheDocument();
  });

  it("ends each category with its sold and revenue subtotal", () => {
    renderTables({ showRevenue: true });
    // sold = 10 + 30 − 5 − 1 = 34, at ₱4
    const subtotal = screen.getByRole('row', { name: /Bread subtotal/ });
    expect(within(subtotal).getByText('34')).toBeInTheDocument();
    expect(within(subtotal).getByText('₱136')).toBeInTheDocument();
  });

  it('subtotal leaves out revenue without the revenue permission', () => {
    renderTables({ showRevenue: false });
    const subtotal = screen.getByRole('row', { name: /Bread subtotal/ });
    expect(within(subtotal).queryByText('₱136')).toBeNull();
  });

  it('shows a count the user may not type as plain text, and the others as inputs', () => {
    renderTables({ showRevenue: false, isEditable: true, editableFields: new Set(['leftover', 'reject']) });
    expect(document.getElementById('inventory-input-9-delivery')).toBeNull();
    expect(document.getElementById('inventory-input-9-leftover')).not.toBeNull();
    expect(document.getElementById('inventory-input-9-reject')).not.toBeNull();
    const cells = within(screen.getByRole('row', { name: /Pandesal/ })).getAllByRole('cell');
    expect(cells[2].textContent?.trim()).toBe('30');
  });

  it('leaves out the columns an admin hid', () => {
    const headers = renderTables({ showRevenue: true, hidden: ['stockPeso', 'deliveryPeso', 'revenue'] });
    expect(headers).toEqual([
      'Product', 'Prev. Leftover', 'Delivery', 'Pull In / Out', 'Total Stock',
      'Leftover', 'Leftover ₱', 'Reject', 'Reject ₱', 'Sold',
    ]);
  });

  it('never hides Product, Delivery, Leftover or Reject', () => {
    const headers = renderTables({ showRevenue: true, hidden: [...SHEET_COLUMNS] });
    expect(headers).toEqual(['Product', 'Delivery', 'Leftover', 'Reject']);
  });

  const width = (row: HTMLElement) =>
    within(row).getAllByRole('cell').reduce((n, c) => n + Number(c.getAttribute('colspan') ?? 1), 0);

  it.each([
    ['day, branch, all shown', { isRange: false, hasBranchFilter: true, hidden: [] }],
    ['day, branch, some hidden', { isRange: false, hasBranchFilter: true, hidden: ['totalStock', 'leftoverPeso', 'sold'] }],
    ['day, all branches', { isRange: false, hasBranchFilter: false, hidden: ['prevLeftover'] }],
    ['range', { isRange: true, hasBranchFilter: true, hidden: ['adjustments'] }],
    ['everything hidden', { isRange: false, hasBranchFilter: true, hidden: [...SHEET_COLUMNS] }],
  ] as const)('keeps rows and subtotal as wide as the header (%s)', (_label, opts) => {
    const headers = renderTables({ showRevenue: true, ...opts, hidden: [...opts.hidden] });
    expect(width(screen.getByRole('row', { name: /Pandesal/ }))).toBe(headers.length);
    expect(width(screen.getByRole('row', { name: /Bread subtotal/ }))).toBe(headers.length);
  });

  it('puts a comment button on each row, marked when a thread is open', () => {
    row.commentCount = 2;
    row.openComments = true;
    try {
      renderTables({ showRevenue: false });
      expect(screen.getByRole('button', { name: 'Comments (2), open' })).toBeInTheDocument();
    } finally {
      row.commentCount = undefined;
      row.openComments = undefined;
    }
  });

  it('still offers a comment button on a row with none yet', () => {
    row.commentCount = 0;
    try {
      renderTables({ showRevenue: false });
      expect(screen.getByRole('button', { name: 'Comments (0)' })).toBeInTheDocument();
    } finally {
      row.commentCount = undefined;
    }
  });

  it('shows no comment button where the view carries no counts (ranges, all branches)', () => {
    renderTables({ showRevenue: false });
    expect(screen.queryByRole('button', { name: /^Comments/ })).toBeNull();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Inventory, Product } from '@/types';
import CountSheet from './CountSheet';
import type { SheetColumnId } from '@/lib/inventory/sheetColumns';

const product = { id: 1, name: 'Pandesal', type: 'BREAD', price: 4 } as Product;
const row = (o: Partial<Inventory> = {}): Inventory => ({
  id: 9, branchId: 1, productId: 1, createdById: null, quantity: 0, delivery: 20, leftover: 0, reject: 0,
  date: '2026-10-16', notes: null, createdAt: '', updatedAt: '', adjustments: [], effectivePrice: 4,
  leftoverCountedAt: null, ...o,
});

type Field = 'delivery' | 'leftover' | 'reject';
function sheet(
  inv: Inventory,
  onSave = vi.fn(),
  opts: { editableFields?: Field[]; hidden?: SheetColumnId[]; canSeeRevenue?: boolean } = {},
) {
  const props = {
    product, queued: undefined, ordered: undefined, position: { n: 1, of: 1 },
    editable: true, canSeeRevenue: opts.canSeeRevenue ?? false, onSave, onClose: vi.fn(),
    editableFields: new Set<Field>(opts.editableFields ?? ['delivery', 'leftover', 'reject']),
    hiddenColumns: new Set<SheetColumnId>(opts.hidden ?? []),
  };
  const view = render(<CountSheet inv={inv} {...props} />);
  return { onSave, rerender: (next: Inventory) => view.rerender(<CountSheet inv={next} {...props} />) };
}

describe('CountSheet', () => {
  it('never sends back a delivery the server changed while the sheet was open', async () => {
    const { onSave, rerender } = sheet(row({ delivery: 20 }));
    // An order finalized meanwhile: the refetch brings the new delivery into the open sheet.
    rerender(row({ delivery: 25 }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Leftover' }), { target: { value: '3' } });
    await userEvent.click(screen.getByRole('button', { name: /Save & next/ }));
    expect(onSave).toHaveBeenCalledWith({ leftover: 3 });
  });

  it('sends only the fields the person changed', async () => {
    const { onSave } = sheet(row({ leftoverCountedAt: '2026-10-16T10:00:00Z', leftover: 5 }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Reject' }), { target: { value: '2' } });
    await userEvent.click(screen.getByRole('button', { name: /Save & next/ }));
    expect(onSave).toHaveBeenCalledWith({ reject: 2 });
  });

  it('offers no way to change delivery to someone who may not edit it', () => {
    sheet(row(), vi.fn(), { editableFields: ['leftover', 'reject'] });
    expect(screen.queryByRole('button', { name: /Edit|Different count/ })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Leftover' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Reject' })).toBeInTheDocument();
  });

  it('shows leftover and reject as text to someone who may only fix delivery', () => {
    sheet(row({ leftoverCountedAt: '2026-10-16T10:00:00Z', leftover: 5, reject: 1 }), vi.fn(), { editableFields: ['delivery'] });
    expect(screen.queryByRole('textbox', { name: 'Leftover' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Reject' })).toBeNull();
    expect(screen.getByText(/Leftover 5 · Reject 1/)).toBeInTheDocument();
  });

  it('leaves out Stock ₱, Sold and Revenue when an admin hid them', () => {
    sheet(row({ leftoverCountedAt: '2026-10-16T10:00:00Z', leftover: 5 }), vi.fn(), {
      hidden: ['stockPeso', 'sold', 'revenue'],
      canSeeRevenue: true,
    });
    // On hand 20 at ₱4 = ₱80; sold 15 = ₱60.
    expect(screen.queryByText(/₱80/)).toBeNull();
    expect(screen.queryByText(/Sold 15/)).toBeNull();
    expect(screen.queryByText(/₱60/)).toBeNull();
  });

  it('offers the row’s comments, marked when a thread is open', () => {
    sheet(row({ commentCount: 1, openComments: true }));
    expect(screen.getByRole('button', { name: 'Comments (1), open' })).toBeInTheDocument();
  });
});

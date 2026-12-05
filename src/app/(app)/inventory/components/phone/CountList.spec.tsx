import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Inventory, Product, ProductType } from '@/types';
import { rowFigures } from '@/lib/inventory/rowFigures';
import type { SheetColumnId } from '@/lib/inventory/sheetColumns';
import CountList from './CountList';

const product = { id: 1, name: 'Pandesal', type: 'BREAD', price: 4 } as Product;
const inv: Inventory = {
  id: 9, branchId: 1, productId: 1, createdById: null, quantity: 0, delivery: 20, leftover: 5, reject: 0,
  date: '2026-10-16', notes: null, createdAt: '', updatedAt: '', adjustments: [], effectivePrice: 4,
  leftoverCountedAt: '2026-10-16T10:00:00Z',
};

function list(hidden: SheetColumnId[]) {
  render(
    <CountList
      rowsByType={new Map<ProductType, Inventory[]>([['BREAD', [inv]]])}
      productById={new Map([[1, product]])}
      figures={(i) => rowFigures(i, undefined, product)}
      hiddenColumns={new Set(hidden)}
      onOpen={vi.fn()}
    />,
  );
}

describe('CountList', () => {
  it('shows Stock ₱ and Sold by default', () => {
    list([]);
    expect(screen.getByText('₱80')).toBeInTheDocument();
    expect(screen.getByText('Sold')).toBeInTheDocument();
  });

  it('drops Stock ₱ and Sold when an admin hid them', () => {
    list(['stockPeso', 'sold']);
    expect(screen.queryByText('₱80')).toBeNull();
    expect(screen.queryByText('Sold')).toBeNull();
    expect(document.querySelector('[data-field="sold"]')).toBeNull();
  });

  it('marks a row with an open comment thread', () => {
    inv.openComments = true;
    try {
      list([]);
      expect(screen.getByLabelText('Open comments')).toBeInTheDocument();
    } finally {
      inv.openComments = undefined;
    }
  });
});

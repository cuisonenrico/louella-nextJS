import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CashDayView } from '@/types';
import CashReconciliation from './CashReconciliation';

const day = (over: Partial<CashDayView> = {}): CashDayView => ({
  branchId: 3, date: '2026-10-01', status: 'OPEN', verifiedAt: null, verifiedBy: null, note: null,
  expenses: [], vale: [], uncountedProducts: 0, openComments: 0,
  totals: { sales: 1000, expenses: 0, vale: 0, expected: 1000, actualCash: 1000, overShort: 0, state: 'BALANCED', drift: [] },
  ...over,
});

function show(d: CashDayView) {
  render(
    <CashReconciliation day={d} canEdit={false} canVerify onSaveCash={vi.fn()} onVerify={vi.fn()} onReopen={vi.fn()} busy={false} />,
  );
}

describe('CashReconciliation open comments', () => {
  it('warns about open comments but still lets the day be verified', () => {
    show(day({ openComments: 2 }));
    expect(screen.getByText(/2 products have open comments/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verify day' })).toBeEnabled();
  });

  it('says nothing when every thread is resolved', () => {
    show(day());
    expect(screen.queryByText(/open comment/)).toBeNull();
  });
});

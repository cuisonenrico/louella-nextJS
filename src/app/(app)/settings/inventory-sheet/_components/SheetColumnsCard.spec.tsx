import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/test/renderWithQuery';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const api = {
  get: vi.fn(),
  update: vi.fn(),
};
vi.mock('@/lib/apiServices', () => ({ inventorySheetSettingsApi: api }));

const { SheetColumnsCard } = await import('./SheetColumnsCard');

describe('SheetColumnsCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue({ data: { hiddenColumns: ['stockPeso'], updatedAt: null } });
    api.update.mockImplementation((hiddenColumns: string[]) => Promise.resolve({ data: { hiddenColumns, updatedAt: null } }));
  });

  it('shows each hideable column switched on unless it is hidden', async () => {
    renderWithQuery(<SheetColumnsCard />);
    expect(await screen.findByRole('switch', { name: 'Stock ₱' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Sold' })).toBeChecked();
  });

  it('offers no switch for the counts people type', async () => {
    renderWithQuery(<SheetColumnsCard />);
    await screen.findByRole('switch', { name: 'Sold' });
    for (const name of ['Delivery', 'Leftover', 'Reject', 'Product']) {
      expect(screen.queryByRole('switch', { name })).toBeNull();
    }
  });

  it('saves the columns switched off', async () => {
    renderWithQuery(<SheetColumnsCard />);
    await userEvent.click(await screen.findByRole('switch', { name: 'Revenue' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save columns' }));
    expect(api.update).toHaveBeenCalledWith(['stockPeso', 'revenue']);
  });

  it('says exactly which columns the phone follows', async () => {
    renderWithQuery(<SheetColumnsCard />);
    expect(await screen.findByText(/On phones, only Stock ₱, Sold and Revenue follow this setting/)).toBeInTheDocument();
  });
});

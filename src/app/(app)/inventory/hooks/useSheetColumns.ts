'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { inventorySheetSettingsApi } from '@/lib/apiServices';
import type { SheetColumnId } from '@/lib/inventory/sheetColumns';

const NONE: ReadonlySet<SheetColumnId> = new Set();

/**
 * The columns an admin hid for everyone (Settings → Inventory sheet). Until
 * the setting loads, or if it cannot, every column shows: hiding is a
 * preference, so it never blocks the sheet.
 */
export function useSheetColumns(): { hiddenColumns: ReadonlySet<SheetColumnId>; isLoading: boolean } {
  const query = useQuery({
    queryKey: ['inventory-sheet-settings'],
    queryFn: () => inventorySheetSettingsApi.get().then((r) => r.data),
    staleTime: 5 * 60_000,
  });
  const hidden = query.data?.hiddenColumns;
  const hiddenColumns = useMemo(() => (hidden ? new Set(hidden) : NONE), [hidden]);
  return { hiddenColumns, isLoading: query.isLoading };
}

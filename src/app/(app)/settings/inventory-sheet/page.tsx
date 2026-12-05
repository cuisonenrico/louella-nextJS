'use client';

import { usePageHeader } from '@/components/layout/usePageHeader';
import { SheetColumnsCard } from './_components/SheetColumnsCard';

export default function InventorySheetSettingsPage() {
  usePageHeader({ title: 'Inventory sheet' });
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <SheetColumnsCard />
    </div>
  );
}

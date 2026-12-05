'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { inventorySheetSettingsApi, type InventorySheetSettings } from '@/lib/apiServices';
import { extractError } from '@/lib/errors';
import {
  SHEET_COLUMNS,
  SHEET_COLUMN_LABELS,
  normalizeHiddenColumns,
  type SheetColumnId,
} from '@/lib/inventory/sheetColumns';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import QueryError from '@/components/QueryError';

const QUERY_KEY = ['inventory-sheet-settings'];

/** Seeded once from the loaded setting, like MultipliersCard: a refetch never clobbers an edit. */
function SheetColumnsForm({ data }: { data: InventorySheetSettings }) {
  const qc = useQueryClient();
  const [hidden, setHidden] = useState<Set<SheetColumnId>>(() => new Set(data.hiddenColumns));

  const toggle = (id: SheetColumnId, shown: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (shown) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = useMutation({
    mutationFn: () => inventorySheetSettingsApi.update(normalizeHiddenColumns([...hidden])),
    onSuccess: (res) => {
      qc.setQueryData(QUERY_KEY, res.data);
      toast.success('Sheet columns saved');
    },
    onError: (err) => toast.error(extractError(err)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Inventory sheet columns</CardTitle>
        <CardDescription>
          Choose which columns everyone sees on the inventory sheet. Hiding a column changes no figure. On phones,
          only Stock ₱, Sold and Revenue follow this setting. Product, Delivery, Leftover and Reject are always
          shown; who may type each count is set in Settings → Permissions (Edit delivery, Edit leftover, Edit
          reject).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {SHEET_COLUMNS.map((id, i) => (
          <div key={id} className="flex flex-col gap-3">
            {i > 0 && <Separator />}
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor={`sheet-col-${id}`}>{SHEET_COLUMN_LABELS[id]}</Label>
              <Switch
                id={`sheet-col-${id}`}
                checked={!hidden.has(id)}
                onCheckedChange={(shown) => toggle(id, shown)}
              />
            </div>
          </div>
        ))}
      </CardContent>
      <CardFooter>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          Save columns
        </Button>
      </CardFooter>
    </Card>
  );
}

export function SheetColumnsCard() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => inventorySheetSettingsApi.get().then((r) => r.data),
  });

  if (isError) return <QueryError error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full" />;
  return <SheetColumnsForm data={data} />;
}

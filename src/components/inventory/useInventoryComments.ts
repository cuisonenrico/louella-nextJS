'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { inventoryApi } from '@/lib/apiServices';
import { extractError } from '@/lib/errors';
import { newIdempotencyKey } from '@/lib/useIdempotencyKey';

/**
 * One inventory row's comment thread. Posting needs signal (it does not go
 * through the phone's offline count queue: a comment is not a count). Success
 * refreshes the thread and the sheet's per-row counts.
 */
export function useInventoryComments(inventoryId: number | null) {
  const qc = useQueryClient();
  const key = ['inventory-comments', inventoryId];
  const thread = useQuery({
    queryKey: key,
    queryFn: () => inventoryApi.comments(inventoryId!).then((r) => r.data),
    enabled: inventoryId != null,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };
  const add = useMutation({
    // A fresh key per attempt: a retried request after a dropped answer is not posted twice.
    mutationFn: (body: string) => inventoryApi.addComment(inventoryId!, body, newIdempotencyKey()),
    onSuccess: refresh,
    onError: (err) => toast.error(extractError(err)),
  });
  const resolve = useMutation({
    mutationFn: () => inventoryApi.resolveComments(inventoryId!),
    onSuccess: () => {
      refresh();
      toast.success('Comments resolved');
    },
    onError: (err) => toast.error(extractError(err)),
  });
  return { thread, add, resolve };
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { inventoryApi } from '@/lib/apiServices';
import { extractError } from '@/lib/errors';

/**
 * One inventory row's comment thread. Posting needs signal (it does not go
 * through the phone's offline count queue: a comment is not a count), so both
 * the read and the post use networkMode 'always': with no signal they fail
 * visibly instead of pausing and firing later. Success refreshes the thread
 * and the sheet's per-row counts.
 */
export function useInventoryComments(inventoryId: number | null) {
  const qc = useQueryClient();
  const key = ['inventory-comments', inventoryId];
  const thread = useQuery({
    queryKey: key,
    queryFn: () => inventoryApi.comments(inventoryId!).then((r) => r.data),
    enabled: inventoryId != null,
    networkMode: 'always',
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };
  const add = useMutation({
    // The caller's key is one per intent (useIdempotencyKey): a resend after a
    // lost answer reuses it, so the server books the comment once.
    mutationFn: ({ body, key }: { body: string; key: string }) => inventoryApi.addComment(inventoryId!, body, key),
    networkMode: 'always',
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

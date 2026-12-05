'use client';

import { useState } from 'react';
import dayjs from 'dayjs';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import QueryError from '@/components/QueryError';
import { COMMENT_MAX_LENGTH } from '@/lib/inventory/comments';
import { useCan } from '@/lib/rbac/useHasFeature';
import { useIdempotencyKey } from '@/lib/useIdempotencyKey';
import { useInventoryComments } from './useInventoryComments';

/**
 * The comments on one inventory row: what the branch flagged for the admin who
 * reviews the day. Shared by the desktop sheet and the phone count sheet.
 */
export default function CommentThread({ inventoryId }: { inventoryId: number }) {
  const canComment = useCan('inventory-history:comment');
  const canResolve = useCan('inventory-history:resolve-comments');
  const { thread, add, resolve } = useInventoryComments(inventoryId);
  const [text, setText] = useState('');
  // One key per comment: kept across resends of the same text, renewed once it
  // posts or the text changes (a different comment is a different intent).
  const [key, renewKey] = useIdempotencyKey();
  const body = text.trim();

  if (thread.isError) return <QueryError error={thread.error} onRetry={() => thread.refetch()} />;
  if (thread.isLoading || !thread.data) return <Skeleton className="h-24 w-full" />;
  const t = thread.data;

  return (
    <div className="flex flex-col gap-3">
      {t.comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No comments on this product for the day.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {t.comments.map((c) => (
            <li key={c.id} className="rounded-md border px-3 py-2">
              <p className="whitespace-pre-wrap text-sm">{c.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {c.author.email} · {dayjs(c.createdAt).format('MMM D, h:mm A')}
              </p>
            </li>
          ))}
        </ul>
      )}

      {!t.open && t.resolvedAt ? (
        <p className="text-xs text-muted-foreground">
          Resolved by {t.resolvedBy ?? 'an admin'} · {dayjs(t.resolvedAt).format('MMM D, h:mm A')}
        </p>
      ) : null}

      {canResolve && t.open ? (
        <Button variant="outline" size="sm" className="self-start" onClick={() => resolve.mutate()} disabled={resolve.isPending}>
          Mark resolved
        </Button>
      ) : null}

      {canComment ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`comment-${inventoryId}`}>New comment</Label>
          <Textarea
            id={`comment-${inventoryId}`}
            value={text}
            maxLength={COMMENT_MAX_LENGTH}
            placeholder="What should the admin check? e.g. only 20 arrived, not 24"
            onChange={(e) => {
              setText(e.target.value);
              renewKey();
            }}
          />
          <Button
            size="sm"
            className="self-end"
            disabled={!body || add.isPending}
            onClick={() =>
              add.mutate(
                { body, key },
                {
                  onSuccess: () => {
                    setText('');
                    renewKey();
                  },
                },
              )
            }
          >
            Post comment
          </Button>
        </div>
      ) : null}
    </div>
  );
}

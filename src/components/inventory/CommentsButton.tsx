'use client';

import { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog';
import { cn } from '@/lib/utils';
import CommentThread from './CommentThread';

/**
 * A row's comment count, amber while a thread is open; opens the thread.
 * Shown on every row, so a branch can start a thread anywhere.
 */
export default function CommentsButton({
  inventoryId,
  productName,
  count,
  open,
}: {
  inventoryId: number;
  productName: string;
  count: number;
  open: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Comments (${count})${open ? ', open' : ''}`}
        className={cn(
          'size-7 gap-0.5 md:size-6',
          open ? 'text-amber-600' : count > 0 ? 'text-muted-foreground' : 'text-muted-foreground/50',
        )}
        onClick={() => setShown(true)}
      >
        <MessageSquare className="h-3.5 w-3.5" />
        {count > 0 ? <span className="text-[10px] font-semibold tabular-nums">{count}</span> : null}
      </Button>
      {shown ? (
        <ResponsiveDialog open onOpenChange={(o) => !o && setShown(false)}>
          <ResponsiveDialogContent className="sm:max-w-md">
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>Comments — {productName}</ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                For the admin who reviews the day. Comments never change a figure.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <CommentThread inventoryId={inventoryId} />
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      ) : null}
    </>
  );
}

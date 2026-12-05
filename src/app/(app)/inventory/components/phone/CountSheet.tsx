'use client';

import { useState } from 'react';
import { ChevronRight, MessageSquare } from 'lucide-react';
import type { Inventory, Product } from '@/types';
import { Button } from '@/components/ui/button';
import { ProductSheet } from '@/components/mobile/ProductSheet';
import { Stepper } from '@/components/mobile/Stepper';
import { rowFigures, type CountFields } from '@/lib/inventory/rowFigures';
import DeliveryBlock from './DeliveryBlock';
import CommentThread from '@/components/inventory/CommentThread';
import type { SheetColumnId } from '@/lib/inventory/sheetColumns';

interface CountSheetProps {
  inv: Inventory;
  product: Product | undefined;
  /** Values already waiting in the phone's queue for this row. */
  queued: CountFields | undefined;
  ordered: number | undefined;
  position: { n: number; of: number };
  editable: boolean;
  /** The counts this user may type (inventory-history:edit-*). */
  editableFields: ReadonlySet<'delivery' | 'leftover' | 'reject'>;
  /** Columns an admin hid for everyone; the phone drops the same figures. */
  hiddenColumns: ReadonlySet<SheetColumnId>;
  canSeeRevenue: boolean;
  onSave: (fields: CountFields) => void;
  onAdjust?: () => void;
  onClose: () => void;
}

const peso = (n: number) => `₱${n.toLocaleString()}`;

/**
 * One product's count. Remount it per row (`key={inv.id}`): its fields start
 * from the row as shown, including anything still waiting in the queue.
 */
export default function CountSheet({
  inv, product, queued, ordered, position, editable, editableFields, hiddenColumns, canSeeRevenue, onSave, onAdjust, onClose,
}: CountSheetProps) {
  const canType = (f: 'delivery' | 'leftover' | 'reject') => editable && editableFields.has(f);
  const showStockPeso = !hiddenColumns.has('stockPeso');
  const showSold = !hiddenColumns.has('sold');
  const showRevenue = canSeeRevenue && !hiddenColumns.has('revenue');
  // What the row says right now — it follows the server while the sheet is open
  // (a refetch after another save, an order finalized in the kitchen). Only the
  // fields the person touches are theirs; the rest keep following the server and
  // are never sent, so a stale figure can never overwrite a newer one.
  const shown = rowFigures(inv, queued, product);
  const [edits, setEdits] = useState<{ delivery?: number; leftover?: number | null; reject?: number }>({});
  const [editingDelivery, setEditingDelivery] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const delivery = edits.delivery ?? shown.delivery;
  const reject = edits.reject ?? shown.reject;
  const leftover = 'leftover' in edits ? (edits.leftover ?? null) : shown.uncounted ? null : shown.leftover;
  const setDelivery = (v: number) => setEdits((e) => ({ ...e, delivery: v }));
  const setReject = (v: number) => setEdits((e) => ({ ...e, reject: v }));
  const setLeftover = (v: number | null) => setEdits((e) => ({ ...e, leftover: v }));

  const live = rowFigures(inv, { ...queued, delivery, reject, ...(leftover !== null && { leftover }) }, product);
  const name = product?.name ?? `Product #${inv.productId}`;

  const save = () => {
    // Only what the person touched. A leftover cleared back to empty is not a count.
    const fields: CountFields = {};
    if (edits.delivery !== undefined) fields.delivery = edits.delivery;
    if (edits.reject !== undefined) fields.reject = edits.reject;
    if (edits.leftover != null) fields.leftover = edits.leftover;
    onSave(fields);
  };

  return (
    <ProductSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={name}
      subtitle={`${position.n} of ${position.of}`}
      footer={
        editable ? (
          <>
            {onAdjust ? (
              <Button variant="outline" className="h-12" onClick={onAdjust}>
                Adjust…
              </Button>
            ) : null}
            <Button className="h-12 flex-1" onClick={save}>
              Save &amp; next <ChevronRight data-icon="inline-end" />
            </Button>
          </>
        ) : (
          <Button variant="outline" className="h-12 flex-1" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <DeliveryBlock
        value={delivery}
        ordered={ordered}
        editing={editingDelivery}
        editable={canType('delivery')}
        onEdit={() => setEditingDelivery(true)}
        onChange={setDelivery}
      />
      <p className="text-sm text-muted-foreground">
        Open {inv.quantity} + Deliv {delivery}
        {live.adjSum !== 0 ? ` ${live.adjSum > 0 ? '+' : '−'} adj ${Math.abs(live.adjSum)}` : ''} = On hand{' '}
        <span className="font-semibold text-foreground">{live.totalStock}</span>
        {showStockPeso ? ` · ${peso(live.stockValue)}` : ''}
      </p>
      {canType('leftover') || canType('reject') ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Leftover</span>
            {canType('leftover') ? (
              <Stepper label="Leftover" value={leftover} onChange={setLeftover} />
            ) : (
              <span className="text-lg font-semibold tabular-nums">{live.uncounted ? '–' : live.leftover}</span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Reject</span>
            {canType('reject') ? (
              <Stepper label="Reject" value={reject} onChange={(v) => setReject(v ?? 0)} />
            ) : (
              <span className="text-lg font-semibold tabular-nums">{live.reject}</span>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm">
          Leftover {live.uncounted ? '–' : live.leftover} · Reject {live.reject}
        </p>
      )}
      <p className="text-sm">
        {live.equipment ? (
          live.sold > 0 ? (
            <span className="font-semibold text-destructive">
              {live.sold} missing{showRevenue ? ` · ${peso(live.revenue)} charged to the drawer` : ''}
            </span>
          ) : live.sold < 0 ? (
            <span className="font-semibold">{-live.sold} found</span>
          ) : (
            <span className="text-muted-foreground">Equipment — none missing</span>
          )
        ) : live.uncounted ? (
          <span className="text-muted-foreground">Not counted yet — enter the leftover to count this day</span>
        ) : showSold ? (
          <>
            <span className="font-semibold">Sold {live.sold}</span>
            {showRevenue ? <span className="text-muted-foreground"> · {peso(live.revenue)}</span> : null}
          </>
        ) : null}
      </p>
      {/* A comment flags what this person may not change (a short delivery) for the
          admin who reviews the day. It needs signal; it is not part of the count queue. */}
      {inv.commentCount !== undefined ? (
        showComments ? (
          <CommentThread inventoryId={inv.id} />
        ) : (
          <Button
            variant="outline"
            className="h-11 justify-start gap-2"
            aria-label={`Comments (${inv.commentCount})${inv.openComments ? ', open' : ''}`}
            onClick={() => setShowComments(true)}
          >
            <MessageSquare data-icon="inline-start" />
            Comments ({inv.commentCount})
            {inv.openComments ? <span className="ml-auto text-xs font-semibold text-amber-700">open</span> : null}
          </Button>
        )
      ) : null}
    </ProductSheet>
  );
}

import { ForbiddenException } from '@nestjs/common';
import { EDIT_FIELD_KEYS, hasPermission } from '@/lib/rbac/features';

/**
 * Per-field edit rights on inventory counts.
 *
 * `inventory-history:create/edit` decide whether a user may write a row at
 * all; these decide which of its three typed counts they may change. Branch
 * managers count leftover and reject; delivery comes from production orders
 * and the office corrects it.
 *
 * Only a *change* is refused, judged against the row as it stood inside the
 * writer's transaction, so a client that resends a whole row (the sheet, the
 * phone queue) still saves the fields it is allowed to. Production-order
 * finalize and autofill are not user edits and do not come through here.
 */
export type EditableField = keyof typeof EDIT_FIELD_KEYS;

const FIELDS: readonly EditableField[] = ['delivery', 'leftover', 'reject'];
const LABEL: Record<EditableField, string> = {
  delivery: 'Delivery',
  leftover: 'Leftover',
  reject: 'Reject',
};

export interface FieldEditCandidate {
  productId: number;
  date: Date;
  delivery?: number;
  leftover?: number;
  reject?: number;
}

export interface StoredCounts {
  delivery: number;
  leftover: number;
  reject: number;
  leftoverCountedAt: Date | null;
}

function changes(field: EditableField, value: number, stored: StoredCounts | undefined): boolean {
  if (!stored) return value !== 0;
  // An entered leftover is a count even when it matches the placeholder 0:
  // writing it sets leftoverCountedAt.
  if (field === 'leftover' && stored.leftoverCountedAt === null) return true;
  return value !== stored[field];
}

/** Fields this edit would change that `permissions` does not allow. */
export function deniedFields(
  candidate: FieldEditCandidate,
  stored: StoredCounts | undefined,
  permissions: readonly string[],
): EditableField[] {
  return FIELDS.filter((field) => {
    const value = candidate[field];
    if (value === undefined || value === null) return false;
    if (hasPermission(permissions, EDIT_FIELD_KEYS[field])) return false;
    return changes(field, value, stored);
  });
}

/** Throws 403 on the first field an edit may not change; the caller's transaction rolls back. */
export function assertFieldEditRights(
  items: ReadonlyArray<{ candidate: FieldEditCandidate; stored?: StoredCounts; productName?: string }>,
  permissions: readonly string[],
): void {
  for (const { candidate, stored, productName } of items) {
    const [field] = deniedFields(candidate, stored, permissions);
    if (!field) continue;
    // Stored dates are UTC midnight of the Manila day (toUtcDay), so the
    // ISO date part is that day.
    const day = candidate.date.toISOString().slice(0, 10);
    throw new ForbiddenException(
      `You cannot change ${LABEL[field]} (product ${productName ?? candidate.productId}, ${day}).`,
    );
  }
}

'use client';

import { useMemo } from 'react';
import { EDIT_FIELD_KEYS } from '@/lib/rbac/features';
import { useCan } from '@/lib/rbac/useHasFeature';

export type EditableField = keyof typeof EDIT_FIELD_KEYS;

/**
 * The counts this user may type, from the same `inventory-history:edit-*` keys
 * the API enforces (src/server/inventory/field-edit-rights.ts). Branch
 * managers get leftover and reject; delivery comes from production orders.
 */
export function useEditableFields(): ReadonlySet<EditableField> {
  const delivery = useCan(EDIT_FIELD_KEYS.delivery);
  const leftover = useCan(EDIT_FIELD_KEYS.leftover);
  const reject = useCan(EDIT_FIELD_KEYS.reject);
  return useMemo(() => {
    const set = new Set<EditableField>();
    if (delivery) set.add('delivery');
    if (leftover) set.add('leftover');
    if (reject) set.add('reject');
    return set;
  }, [delivery, leftover, reject]);
}

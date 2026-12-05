import type { FieldRightsViolation } from '@/types';

/**
 * The counts that would stop this import in the chosen mode. "skip" leaves
 * days that already hold data alone, so their violations do not matter; the
 * server judges the same set (inventory-import.service importWorkbook).
 */
export function blockingViolations(
  violations: readonly FieldRightsViolation[] | undefined,
  mode: 'skip' | 'overwrite',
  conflictDates: readonly string[],
): FieldRightsViolation[] {
  const all = violations ?? [];
  if (mode === 'overwrite') return [...all];
  return all.filter((v) => !conflictDates.includes(v.sheetDate));
}

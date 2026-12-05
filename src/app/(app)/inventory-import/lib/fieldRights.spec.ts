import { describe, expect, it } from 'vitest';
import { blockingViolations } from './fieldRights';

const v = (sheetDate: string) => ({ sheetDate, product: 'Pandesal', field: 'delivery' as const });

describe('blockingViolations', () => {
  it('blocks overwrite on any violation', () => {
    expect(blockingViolations([v('2026-04-14')], 'overwrite', ['2026-04-14'])).toHaveLength(1);
  });

  it('ignores violations on days that skip mode leaves alone', () => {
    expect(blockingViolations([v('2026-04-14'), v('2026-04-15')], 'skip', ['2026-04-14'])).toEqual([v('2026-04-15')]);
  });

  it('blocks a plain import (no conflicting days) on any violation', () => {
    expect(blockingViolations([v('2026-04-15')], 'skip', [])).toHaveLength(1);
  });

  it('tolerates a preview from before the field existed', () => {
    expect(blockingViolations(undefined, 'skip', [])).toEqual([]);
  });
});

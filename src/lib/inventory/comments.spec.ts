import { describe, expect, it } from 'vitest';
import { isThreadOpen } from './comments';

const t1 = '2026-12-05T01:00:00.000Z';
const t2 = '2026-12-05T02:00:00.000Z';

describe('isThreadOpen', () => {
  it('is closed with no comments', () => expect(isThreadOpen(null, null)).toBe(false));
  it('is open with a comment never resolved', () => expect(isThreadOpen(t1, null)).toBe(true));
  it('is closed once resolved after the last comment', () => expect(isThreadOpen(t1, t2)).toBe(false));
  it('reopens on a comment after the resolve', () => expect(isThreadOpen(t2, t1)).toBe(true));
  it('is closed when resolved at the same instant', () => expect(isThreadOpen(t1, t1)).toBe(false));
  it('accepts Dates', () => expect(isThreadOpen(new Date(t2), new Date(t1))).toBe(true));
});

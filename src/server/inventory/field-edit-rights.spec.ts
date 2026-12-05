import { ForbiddenException } from '@nestjs/common';
import { ROLE_DEFAULTS } from '@/lib/rbac/features';
import { assertFieldEditRights, deniedFields, type StoredCounts } from './field-edit-rights';

const MGR = ROLE_DEFAULTS.MANAGER;
const ADMIN = ROLE_DEFAULTS.ADMIN;
const day = new Date('2026-12-05T00:00:00.000Z');
const stored = (over: Partial<StoredCounts> = {}): StoredCounts => ({
  delivery: 10,
  leftover: 0,
  reject: 0,
  leftoverCountedAt: null,
  ...over,
});

describe('deniedFields', () => {
  it('refuses a manager typing delivery on a new row', () => {
    expect(deniedFields({ productId: 1, date: day, delivery: 5 }, undefined, MGR)).toEqual(['delivery']);
  });

  it('lets a manager initialise a new row with delivery 0 and a leftover', () => {
    expect(deniedFields({ productId: 1, date: day, delivery: 0, leftover: 3 }, undefined, MGR)).toEqual([]);
  });

  it('lets a manager resend an unchanged delivery alongside a leftover', () => {
    expect(
      deniedFields({ productId: 1, date: day, delivery: 10, leftover: 2 }, stored(), MGR),
    ).toEqual([]);
  });

  it('refuses a manager changing a stored delivery', () => {
    expect(deniedFields({ productId: 1, date: day, delivery: 11 }, stored(), MGR)).toEqual(['delivery']);
  });

  it('lets an admin change delivery', () => {
    expect(deniedFields({ productId: 1, date: day, delivery: 11 }, stored(), ADMIN)).toEqual([]);
  });

  it('treats a leftover on an uncounted row as a change even when the value matches', () => {
    const noLeftover = MGR.filter((k) => k !== 'inventory-history:edit-leftover');
    expect(deniedFields({ productId: 1, date: day, leftover: 0 }, stored(), noLeftover)).toEqual(['leftover']);
  });

  it('treats a leftover of 0 on a new row as a change, since writing it counts the day', () => {
    const noLeftover = MGR.filter((k) => k !== 'inventory-history:edit-leftover');
    expect(deniedFields({ productId: 1, date: day, leftover: 0 }, undefined, noLeftover)).toEqual(['leftover']);
  });

  it('ignores an unchanged leftover on a counted row', () => {
    const noLeftover = MGR.filter((k) => k !== 'inventory-history:edit-leftover');
    expect(
      deniedFields(
        { productId: 1, date: day, leftover: 4 },
        stored({ leftover: 4, leftoverCountedAt: day }),
        noLeftover,
      ),
    ).toEqual([]);
  });

  it('ignores fields the edit does not carry', () => {
    expect(deniedFields({ productId: 1, date: day }, stored(), [])).toEqual([]);
  });
});

describe('assertFieldEditRights', () => {
  it('names the field, product and day it refuses', () => {
    expect(() =>
      assertFieldEditRights(
        [{ candidate: { productId: 7, date: day, delivery: 9 }, stored: stored(), productName: 'Pandesal' }],
        MGR,
      ),
    ).toThrow(new ForbiddenException('You cannot change Delivery (product Pandesal, 2026-12-05).'));
  });

  it('falls back to the product id when no name is given', () => {
    expect(() =>
      assertFieldEditRights([{ candidate: { productId: 7, date: day, reject: 1 } }], []),
    ).toThrow('You cannot change Reject (product 7, 2026-12-05).');
  });

  it('passes when every field is allowed', () => {
    expect(() =>
      assertFieldEditRights([{ candidate: { productId: 7, date: day, leftover: 2, reject: 1 } }], MGR),
    ).not.toThrow();
  });
});

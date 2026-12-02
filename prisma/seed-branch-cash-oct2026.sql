-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Branch Cash Seed (counted cash, branch C2)
-- Source: Oct30-Nov13-2026.xlsx. GENERATED — do not edit by hand. Regenerate with:
--   node scripts/generate-workbook-seeds.mjs Oct30-Nov13-2026.xlsx --tag oct2026 --through 2026-11-10
--
-- Owns: BranchCashDay.actualCash for branch "C2" on the seeded days.
-- Run AFTER seed-inventory-oct2026.sql.
--
-- actualCash = the sheet's "ACTUAL SALES" (the cash counted in the drawer).
-- Days stay OPEN: an admin reviews and verifies them in /branch-cash. A day
-- that is already VERIFIED is left untouched (it is locked).
--
-- Only the count is loaded. The sheet's own "Expected Sales" also adds PULLIN
-- and subtracts PULLOUT and "Less: Out"; those are peso totals with no product
-- breakdown and are NOT in the app, so the app's over/short (counted cash −
-- sales − expenses − vale) differs from the sheet's "SHORT / OVER" by exactly
-- that amount each day.
--
-- Days: 10-31 ₱31413, 11-01 ₱35218, 11-02 ₱21860, 11-03 ₱21869, 11-04 ₱20428, 11-05 ₱18917, 11-06 ₱17942, 11-07 ₱30283, 11-08 ₱22316, 11-09 ₱20239
-- ---------------------------------------------------------------------------

BEGIN;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "Branch" WHERE name = 'C2' AND "deletedAt" IS NULL;
  IF n <> 1 THEN
    RAISE EXCEPTION 'expected exactly one live branch named C2, found %', n;
  END IF;
END $$;

INSERT INTO "BranchCashDay" ("branchId", date, "actualCash", note, status, "createdAt", "updatedAt")
SELECT b.id, v.day::date, v.actual_cash, 'Counted cash from Oct30-Nov13-2026.xlsx', 'OPEN', NOW(), NOW()
FROM (VALUES
  ('2026-10-31',   31413.00),
  ('2026-11-01',   35218.00),
  ('2026-11-02',   21860.00),
  ('2026-11-03',   21869.00),
  ('2026-11-04',   20428.00),
  ('2026-11-05',   18917.00),
  ('2026-11-06',   17942.00),
  ('2026-11-07',   30283.00),
  ('2026-11-08',   22316.00),
  ('2026-11-09',   20239.00)
) AS v(day, actual_cash)
CROSS JOIN (SELECT id FROM "Branch" WHERE name = 'C2' AND "deletedAt" IS NULL) b
ON CONFLICT ("branchId", date) DO UPDATE SET
  "actualCash" = EXCLUDED."actualCash",
  note         = EXCLUDED.note,
  "updatedAt"  = NOW()
WHERE "BranchCashDay".status = 'OPEN';

COMMIT;

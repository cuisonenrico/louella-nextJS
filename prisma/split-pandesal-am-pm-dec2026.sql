-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — split "Pandesal" into Pandesal AM / Pandesal PM (in place)
--
-- For a database ALREADY seeded from the oct2026 files (production). A fresh
-- database gets the split from the regenerated seed-*-oct2026.sql instead;
-- do not run both.
--
-- Needs migration 20261202100000_product_alias_page (ProductAlias.page).
-- One transaction; aborts without writing if the data is not what it expects.
--
-- The paper sheet lists "Pandesal" twice at ₱3: page 1 is the morning
-- delivery, page 2 the afternoon one. The seed summed them into one product;
-- the client wants two (2026-12-02). Nothing is deleted:
--
--   * Product "Pandesal" keeps its id and becomes "Pandesal AM", so its
--     production rows, order items and audit history stay with the morning
--     batch.
--   * "Pandesal PM" is added (BREAD, ₱3, price history from 2026-10-29) and
--     slotted at its sheet position, after the cake-page rows before it.
--   * Page-scoped aliases route the sheet's bare "Pandesal" by page, so the
--     same workbook still imports in-app.
--   * C2 2026-10-31 .. 11-09: each day's combined row is split into the page
--     1 and page 2 figures from Oct30-Nov13-2026.xlsx (the same numbers as
--     the regenerated seed-inventory-oct2026.sql). AM + PM = the old row on
--     every figure, checked before writing, so those days' sales are unchanged.
--   * C2 2026-11-10: entered in the app as one Pandesal (delivery 600,
--     leftover 340, reject 178). It cannot be split from the workbook, so it
--     stays on AM; PM opens at its 11-09 close (179) and is left UNCOUNTED.
--     A manager should enter PM's 11-10 figures, or that cash day stays
--     unverifiable.
--   * Every later day, and every other branch: PM gets the carried row autofill
--     would write (C2: 179, uncounted; elsewhere 0).
--
-- Afterwards: npx tsx scripts/repair-stock-chains.ts   (dry run: expect no
-- Pandesal changes; the openings written here already follow the chain).
-- ---------------------------------------------------------------------------

BEGIN;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "Product" WHERE name = 'Pandesal' AND "deletedAt" IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'expected one live product "Pandesal", found %', n; END IF;
  SELECT COUNT(*) INTO n FROM "Product" WHERE name IN ('Pandesal AM', 'Pandesal PM') AND "deletedAt" IS NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'Pandesal AM/PM already exist — already split?'; END IF;
  SELECT COUNT(*) INTO n FROM "Branch" WHERE name = 'C2' AND "deletedAt" IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'expected exactly one live branch named C2, found %', n; END IF;
END $$;

-- Page 1 (AM) and page 2 (PM) per day, from Oct30-Nov13-2026.xlsx.
CREATE TEMP TABLE split (day date, am_q int, am_d int, am_l int, am_r int,
                                   pm_q int, pm_d int, pm_l int, pm_r int) ON COMMIT DROP;
INSERT INTO split VALUES
  ('2026-10-31', 230, 720,  50, 210,  113, 480, 302, 0),
  ('2026-11-01',  50, 840, 270, 236,  302, 480, 250, 0),
  ('2026-11-02', 270, 600, 320, 182,  250, 360, 190, 0),
  ('2026-11-03', 320, 600, 270, 226,  190, 360,  73, 0),
  ('2026-11-04', 270, 600, 110, 178,   73, 360,  97, 0),
  ('2026-11-05', 110, 600,  80, 108,   97, 360, 122, 0),
  ('2026-11-06',  80, 840, 196, 124,  122, 360, 133, 0),
  ('2026-11-07', 196, 840,  90, 176,  133, 600, 229, 0),
  ('2026-11-08',  90, 960, 258, 155,  229, 360, 162, 0),
  ('2026-11-09', 258, 600, 340, 212,  162, 360, 179, 0);

-- The stored combined rows must be exactly AM + PM, or this is not the
-- database the workbook seeded.
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(s.day::text, ', ') INTO bad
  FROM split s
  LEFT JOIN "Inventory" i
    ON i.date = s.day AND i."deletedAt" IS NULL
   AND i."productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal' AND "deletedAt" IS NULL)
   AND i."branchId"  = (SELECT id FROM "Branch"  WHERE name = 'C2'       AND "deletedAt" IS NULL)
  WHERE i.id IS NULL
     OR i.quantity <> s.am_q + s.pm_q OR i.delivery <> s.am_d + s.pm_d
     OR i.leftover <> s.am_l + s.pm_l OR i.reject   <> s.am_r + s.pm_r;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'C2 Pandesal rows differ from the workbook on: %', bad;
  END IF;
END $$;

UPDATE "Product" SET name = 'Pandesal AM'
WHERE name = 'Pandesal' AND "deletedAt" IS NULL;

-- Slot PM at its sheet position (where the regenerated seed puts it).
UPDATE "Product" SET "sortOrder" = "sortOrder" + 1 WHERE "sortOrder" >= 66;

INSERT INTO "Product" (name, type, "sortOrder", price, "isActive", date, "createdAt")
SELECT 'Pandesal PM', 'BREAD', 66, am.price, true, am.date, NOW()
FROM "Product" am WHERE am.name = 'Pandesal AM' AND am."deletedAt" IS NULL;

INSERT INTO "ProductPriceHistory" ("productId", price, "effectiveAt", "createdAt")
SELECT pm.id, h.price, h."effectiveAt", NOW()
FROM "ProductPriceHistory" h
JOIN "Product" am ON am.id = h."productId" AND am.name = 'Pandesal AM'
CROSS JOIN (SELECT id FROM "Product" WHERE name = 'Pandesal PM') pm;

INSERT INTO "ProductAlias" ("productId", "sheetLabel", section, "priceHint", page, notes, "createdAt")
SELECT p.id, 'pandesal', NULL, NULL, v.page, 'page 1 = AM delivery, page 2 = PM (split 2026-12-02)', NOW()
FROM (VALUES ('Pandesal AM', 1), ('Pandesal PM', 2)) AS v(name, page)
JOIN "Product" p ON p.name = v.name AND p."deletedAt" IS NULL;

-- C2, workbook days: AM takes page 1's figures …
UPDATE "Inventory" i
SET quantity = s.am_q, delivery = s.am_d, leftover = s.am_l, reject = s.am_r, "updatedAt" = NOW()
FROM split s
WHERE i.date = s.day AND i."deletedAt" IS NULL
  AND i."productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal AM')
  AND i."branchId"  = (SELECT id FROM "Branch"  WHERE name = 'C2' AND "deletedAt" IS NULL);

-- … and PM page 2's, counted like the seed wrote them.
INSERT INTO "Inventory"
  ("branchId", "productId", date, quantity, delivery, leftover, reject,
   "isAutoGenerated", "leftoverCountedAt", "createdAt", "updatedAt")
SELECT b.id, pm.id, s.day, s.pm_q, s.pm_d, s.pm_l, s.pm_r, false, NOW(), NOW(), NOW()
FROM split s
CROSS JOIN (SELECT id FROM "Product" WHERE name = 'Pandesal PM') pm
CROSS JOIN (SELECT id FROM "Branch" WHERE name = 'C2' AND "deletedAt" IS NULL) b;

-- C2 from 11-10. The 11-10 row opened at the combined close (519); AM now
-- opens at its own 11-09 close, 340 (PM's 179 moves to PM). Its entered
-- delivery 600 / leftover 340 / reject 178 stay. Every later day is a plain
-- carry of 340, which is already AM's close. PM carries 179, uncounted.
DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "Inventory" i
  WHERE i."productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal AM')
    AND i."branchId"  = (SELECT id FROM "Branch"  WHERE name = 'C2' AND "deletedAt" IS NULL)
    AND i.date >= DATE '2026-11-10' AND i."deletedAt" IS NULL
    AND CASE WHEN i.date = DATE '2026-11-10'
             THEN NOT (i.quantity = 519 AND i.delivery = 600 AND i.leftover = 340 AND i.reject = 178)
             ELSE (i.quantity <> 340 OR i.leftover <> 340 OR i.delivery <> 0 OR i.reject <> 0 OR i."leftoverCountedAt" IS NOT NULL)
        END;
  IF n <> 0 THEN
    RAISE EXCEPTION 'C2 Pandesal has % row(s) from 2026-11-10 that changed since 2026-12-02 — split them by hand', n;
  END IF;
END $$;

UPDATE "Inventory" i SET quantity = 340, "updatedAt" = NOW()
WHERE i."productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal AM')
  AND i."branchId"  = (SELECT id FROM "Branch"  WHERE name = 'C2' AND "deletedAt" IS NULL)
  AND i.date = DATE '2026-11-10' AND i."deletedAt" IS NULL;

INSERT INTO "Inventory"
  ("branchId", "productId", date, quantity, delivery, leftover, reject,
   "isAutoGenerated", "leftoverCountedAt", notes, "createdAt", "updatedAt")
SELECT i."branchId", pm.id, i.date,
       CASE WHEN b.name = 'C2' THEN 179 ELSE 0 END, 0,
       CASE WHEN b.name = 'C2' THEN 179 ELSE 0 END, 0,
       true, NULL, 'Auto-generated: Pandesal PM split from Pandesal', NOW(), NOW()
FROM "Inventory" i
JOIN "Branch" b ON b.id = i."branchId"
CROSS JOIN (SELECT id FROM "Product" WHERE name = 'Pandesal PM') pm
WHERE i."productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal AM')
  AND i."deletedAt" IS NULL
  AND NOT (b.name = 'C2' AND i.date <= DATE '2026-11-09')
ON CONFLICT ("branchId", "productId", date) DO NOTHING;

-- Every AM row has its PM twin.
DO $$
DECLARE am int; pm int;
BEGIN
  SELECT COUNT(*) INTO am FROM "Inventory" WHERE "deletedAt" IS NULL
    AND "productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal AM');
  SELECT COUNT(*) INTO pm FROM "Inventory" WHERE "deletedAt" IS NULL
    AND "productId" = (SELECT id FROM "Product" WHERE name = 'Pandesal PM');
  IF am <> pm THEN RAISE EXCEPTION 'AM has % rows, PM %', am, pm; END IF;
END $$;

COMMIT;

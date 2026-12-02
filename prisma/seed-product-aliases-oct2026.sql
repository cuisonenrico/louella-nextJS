-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Product Alias Seed
-- Source: Oct30-Nov13-2026.xlsx. GENERATED — do not edit by hand. Regenerate with:
--   node scripts/generate-workbook-seeds.mjs Oct30-Nov13-2026.xlsx --tag oct2026 --through 2026-11-10
--
-- Owns: ProductAlias. Run AFTER seed-products-oct2026.sql.
--
-- The catalog renames same-labelled products by appending their price
-- (seed-products-oct2026.sql). The bakery's sheets still say the bare label, so
-- these rows map each label back to the right product for Settings → Import:
--   * one product per label within a section (main body vs the "Bote:"
--     deposit block): the section alone decides — no price needed;
--   * several in the same section: every price each was sold at in this
--     workbook. A NEW price for one of these labels will refuse to import
--     (by design — LabelResolver never guesses) and needs one more row here;
--   * a label split by page (Pandesal: page 1 = AM, page 2 = PM): the page.
--     Needs migration 20261202100000_product_alias_page.
--
-- Drop these once the bakery renames the labels on its own sheets to match
-- the catalog.
-- ---------------------------------------------------------------------------

BEGIN;

TRUNCATE TABLE "ProductAlias" RESTART IDENTITY;

INSERT INTO "ProductAlias" ("productId", "sheetLabel", section, "priceHint", page, notes, "createdAt")
SELECT p.id, v.label, v.section, v.price_hint, v.page, v.notes, NOW()
FROM (VALUES
  ('Pandesal AM',          'pandesal',        NULL::text,     NULL::numeric,         1, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Pandesal PM',          'pandesal',        NULL::text,     NULL::numeric,         2, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Spanish Bread ₱5',     'spanish bread',   NULL::text,             5.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Spanish Bread ₱8',     'spanish bread',   NULL::text,             8.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Pandesal Pack ₱40',    'pandesal pack',   NULL::text,            40.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Pandesal Pack ₱40',    'pandesal pack',   NULL::text,           400.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Pandesal Pack ₱40',    'pandesal pack',   NULL::text,           800.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Pandesal Pack ₱1000',  'pandesal pack',   NULL::text,          1000.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Bonette ₱30',          'bonette',         NULL::text,            30.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Bonette ₱8',           'bonette',         NULL::text,             8.00, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Litro ₱45',            'litro',           NULL::text,     NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Litro ₱10',            'litro',           'bote',         NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Kasalo ₱35',           'kasalo',          NULL::text,     NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Kasalo ₱10',           'kasalo',          'bote',         NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Cobra ₱20',            'cobra',           NULL::text,     NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Cobra ₱5',             'cobra',           'bote',         NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Vitamilk ₱25',         'vitamilk',        NULL::text,     NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx'),
  ('Vitamilk ₱5',          'vitamilk',        'bote',         NULL::numeric, NULL::int, 'generated from Oct30-Nov13-2026.xlsx')
) AS v(name, label, section, price_hint, page, notes)
JOIN "Product" p ON p.name = v.name AND p."deletedAt" IS NULL;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "ProductAlias";
  IF n <> 18 THEN
    RAISE EXCEPTION 'expected 18 aliases, wrote % — run seed-products-oct2026.sql first', n;
  END IF;
END $$;

COMMIT;

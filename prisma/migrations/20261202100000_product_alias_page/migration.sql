-- A sheet label listed twice at the same price on purpose: "Pandesal" on
-- page 1 is the morning delivery, "Pandesal" on page 2 the afternoon one, and
-- the client keeps them as two products (Pandesal AM / Pandesal PM). Neither
-- section nor price can tell those rows apart, so an alias may also name the
-- page block it applies to. NULL = any page, as before.
ALTER TABLE "ProductAlias" ADD COLUMN "page" INTEGER;

-- The lookup key gains the page, so one label may map to a different product
-- on each page. Same COALESCE-to-sentinel reasoning as the original index.
DROP INDEX "ProductAlias_lookup_key";
CREATE UNIQUE INDEX "ProductAlias_lookup_key"
  ON "ProductAlias" (lower(trim("sheetLabel")), COALESCE(section, ''), COALESCE("priceHint", -1), COALESCE("page", 0));

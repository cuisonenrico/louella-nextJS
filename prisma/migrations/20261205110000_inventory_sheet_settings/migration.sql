-- Which inventory sheet columns everyone sees (Settings → Inventory sheet).
-- Singleton, id 1; no row means every column is shown.
CREATE TABLE "InventorySheetSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "hiddenColumns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedById" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventorySheetSettings_pkey" PRIMARY KEY ("id")
);

-- Register the settings page's feature key (overrides reference Feature.key).
-- Grants nothing: ADMIN holds it by default in ROLE_DEFAULTS.
INSERT INTO "Feature" (key, label, description, "createdAt") VALUES
  ('inventory-sheet-settings', 'Inventory Sheet', 'Choose which inventory sheet columns everyone sees', NOW())
ON CONFLICT (key) DO UPDATE
  SET label = EXCLUDED.label,
      description = EXCLUDED.description;

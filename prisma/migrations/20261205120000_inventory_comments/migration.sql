-- Inventory row comments: a thread per row, resolved by an admin.
ALTER TABLE "Inventory" ADD COLUMN "commentsResolvedAt" TIMESTAMP(3),
ADD COLUMN "commentsResolvedById" INTEGER;

CREATE TABLE "InventoryComment" (
    "id" SERIAL NOT NULL,
    "inventoryId" INTEGER NOT NULL,
    "authorId" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InventoryComment_inventoryId_createdAt_idx" ON "InventoryComment"("inventoryId", "createdAt");
CREATE INDEX "InventoryComment_authorId_idx" ON "InventoryComment"("authorId");

ALTER TABLE "InventoryComment" ADD CONSTRAINT "InventoryComment_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryComment" ADD CONSTRAINT "InventoryComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The two permission keys (overrides reference Feature.key). Grants nothing:
-- defaults live in ROLE_DEFAULTS.
INSERT INTO "Feature" (key, label, description, "createdAt") VALUES
  ('inventory-history:comment', 'Comment on rows', 'Leave comments on an inventory row for the admin who reviews the day', NOW()),
  ('inventory-history:resolve-comments', 'Resolve comments', 'Mark an inventory row''s comments as dealt with', NOW())
ON CONFLICT (key) DO UPDATE
  SET label = EXCLUDED.label,
      description = EXCLUDED.description;

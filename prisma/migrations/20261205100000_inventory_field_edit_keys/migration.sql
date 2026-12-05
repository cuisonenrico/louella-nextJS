-- Register the per-field inventory edit keys from src/lib/rbac/features.ts.
--
-- RoleFeaturePermission / UserFeaturePermission reference Feature.key, so the
-- keys must exist before the permissions matrix can store an override.
-- Grants nothing: role defaults live in ROLE_DEFAULTS in code (MANAGER gets
-- leftover + reject; INVENTORY and ADMIN get all three).
INSERT INTO "Feature" (key, label, description, "createdAt") VALUES
  ('inventory-history:edit-delivery', 'Edit delivery', 'Type or correct the Delivery figure on the inventory sheet and import', NOW()),
  ('inventory-history:edit-leftover', 'Edit leftover', 'Type the Leftover count on the inventory sheet and import', NOW()),
  ('inventory-history:edit-reject', 'Edit reject', 'Type the Reject count on the inventory sheet and import', NOW())
ON CONFLICT (key) DO UPDATE
  SET label = EXCLUDED.label,
      description = EXCLUDED.description;

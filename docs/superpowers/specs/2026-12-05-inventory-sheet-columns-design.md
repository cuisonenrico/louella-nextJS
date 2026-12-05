# Inventory sheet: admin-chosen columns and per-field edit rights

Date: 2026-12-05 · Status: approved 2026-12-05

## Why

The client wants to decide what the inventory sheet (`/inventory/details`) shows
without asking for a code change, and wants branch managers limited to typing
**Leftover** and **Reject**. Delivery comes from finalized production orders;
an admin (or the kitchen) corrects it when it is wrong.

## Goals

1. **One column layout for everyone**, set by an admin in Settings.
2. **Per-field edit rights** for the three typed columns (Delivery, Leftover,
   Reject), enforced by the server on every write path, desktop and phone.
3. Defaults: Manager may edit Leftover + Reject; Admin and the kitchen may edit
   all three.

## Non-goals

- Per-branch or per-role layouts (decided: one setting for everyone).
- Column reordering or renaming.
- Changing the XLSX export, subtotal maths or the derived figures.
  (The XLSX *import* does change: see Edit rights.)

## Anti-goals

- A column hidden while someone is still expected to type into it (counts that
  silently never get entered).
- Edit rights that only grey a cell out — the API must refuse.
- A second permission system beside Settings → Permissions.

## Approaches considered

- **A. Visibility on a new settings page, edit rights in Permissions** — picked.
  Reuses the existing role/user override model; "who can do what" stays in one
  place; per-person exceptions come free. Cost: two screens to configure.
- **B. Both on one Inventory sheet page** ("Managers can edit" switches checked
  by role). One screen, but a parallel permission system that knows only
  "manager" and allows no per-person exceptions. Rejected.

## Design

### Column visibility (Settings → Inventory sheet)

- New singleton table `InventorySheetSettings` (id 1, like `PayrollSettings`):
  `hiddenColumns text[]` (default empty), `updatedById`, `updatedAt`.
  Storing *hidden* columns means a column added later is shown by default.
- Hideable columns (stable ids): `prevLeftover`, `deliveryPeso`,
  `adjustments`, `totalStock`, `stockPeso`, `leftoverPeso`, `rejectPeso`,
  `sold`, `revenue`. **Product, Delivery, Leftover and Reject** are always shown.
- `GET /api/v1/inventory-sheet-settings` — any authenticated user.
  `PUT` — `@Roles(ADMIN)`, feature key `inventory-sheet-settings` (new Settings
  feature, admin default). DTO accepts only known ids.
- Existing rules still apply on top: range mode still hides the single-day
  columns, Adjustments still needs a branch filter, and the `revenue` panel key
  still hides Revenue from those without it. A setting can only remove a
  column, never force one back on.
- **Typed columns are always shown** (decided 2026-12-05): Delivery, Leftover
  and Reject are not on the settings page. The layout is one for everyone, so
  hiding one would also hide it from the admin and kitchen who enter and correct
  it — and ADMIN/INVENTORY always hold the edit keys, so a "can't hide while
  editable" guard would never let them be hidden anyway.
- The sheet's subtotal row follows the same visible-column list, so blank
  filler cells stay aligned.
- Phone count list / product sheet: hides the same fields where they appear.

### Edit rights (Settings → Permissions)

- Three new actions under `inventory-history`:
  `edit-delivery`, `edit-leftover`, `edit-reject` (minRole `INVENTORY`, matching
  the existing write endpoints so `rbac-matrix.spec` stays green).
- `ROLE_DEFAULTS`: MANAGER gets `edit-leftover` + `edit-reject`; ADMIN gets all
  three; INVENTORY keeps all three (today's behaviour for that role).
  The kitchen account gets `edit-delivery` through a role/user override if it is
  not already ADMIN — to be checked against prod users during implementation.
- **Server enforcement** in `InventoryService` (create, bulk create, bulk
  patch, single patch): for each of delivery/leftover/reject in the payload,
  if the value *differs from the stored value* (or is non-zero on a new row) and
  the user lacks the key, refuse the whole request with 403 naming the field.
  Unchanged values pass, so a client that resends the full row still works.
- **XLSX import respects the same keys** (decided 2026-12-05): an import that
  would change delivery, leftover or reject for a user lacking the matching
  key is refused at preview and again at commit, naming the field.
- **Not affected:** production-order finalize (adds to delivery server-side,
  not a user edit), autofill.
- **Sheet / phone UI:** a field the user cannot edit renders as read-only text,
  is skipped by keyboard navigation, and is never queued by the phone count
  queue.

## Tests

- Unit: `resolve-permissions` defaults; service refusal per field (changed vs.
  unchanged value); settings DTO rejects unknown and typed ids.
- E2E (Playwright, same change): admin hides a column → gone for a manager;
  manager sees Delivery read-only and a direct API PATCH of delivery gets 403;
  manager can still save leftover/reject; admin corrects delivery; the settings
  page offers no switch for Delivery/Leftover/Reject and the API rejects them. Coverage table §8 updated.

## Left to the builder

- Exact page layout of Settings → Inventory sheet (a list of switches).
- Wording of the 403 and guard messages.
- (Settled: INVENTORY is the kitchen role — it holds `all-branches` — and keeps
  all three edit keys.)

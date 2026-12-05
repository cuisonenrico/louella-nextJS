# Inventory Sheet Columns + Per-Field Edit Rights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins choose which inventory-sheet columns everyone sees, and Delivery / Leftover / Reject each get their own edit permission, enforced on the sheet, the phone count, the API and the XLSX import.

**Architecture:** Edit rights are three new action keys under `inventory-history` in `src/lib/rbac/features.ts`, checked by one pure function (`assertFieldEditRights`) that every inventory writer calls inside its transaction against the row as it stood. Column visibility is a singleton `InventorySheetSettings` row served by a small Nest module and edited on `/settings/inventory-sheet`; the sheet and phone read it through one hook.

**Tech Stack:** Next.js 16 / React, TanStack Query, NestJS 11, Prisma (Postgres), jest (server), vitest (web), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-05-inventory-sheet-columns-design.md`

## Global Constraints

- New keys: `inventory-history:edit-delivery`, `inventory-history:edit-leftover`, `inventory-history:edit-reject`, minRole `INVENTORY`.
- Role defaults: ADMIN all three; INVENTORY all three (this is the kitchen role — it holds `all-branches`); MANAGER `edit-leftover` + `edit-reject` only; VIEWER/USER none.
- Hideable column ids (exact, in sheet order): `prevLeftover`, `deliveryPeso`, `adjustments`, `totalStock`, `stockPeso`, `leftoverPeso`, `rejectPeso`, `sold`, `revenue`. Product, Delivery, Leftover and Reject are always shown and are not ids.
- Settings feature key `inventory-sheet-settings`, nav group `Settings`, href `/settings/inventory-sheet`, label `Inventory Sheet`, order 64; writes `@Roles(ADMIN)`; `GET` open to any authenticated user (`@Public` not used).
- Refusal is HTTP 403 with message `You cannot change <Delivery|Leftover|Reject> (product <name or id>, <YYYY-MM-DD>).` Whole request rolls back.
- Production-order finalize and autofill are not user edits and do not call the check.
- Next.js 16: read `node_modules/next/dist/docs/` before touching routing/page conventions.
- Every task touching `prisma/schema.prisma` runs `npm run prisma:generate` with the dev server stopped (Windows EPERM). `.env` is production — never run `prisma migrate dev` against it; create the migration with `--create-only` against the e2e DB (`.env.e2e`) or write the SQL by hand.

## Review Focus

1. **Leftover on an uncounted row sent with the stored value** (e.g. stored 0, user types 0) is still a count (`leftoverCountedAt` is set) → treat "leftover provided on a row with `leftoverCountedAt = null`" as a change. Test in Task 2.
2. **Full-row resend** — desktop sheet / phone queue sending `delivery` unchanged alongside a leftover edit from a manager must succeed. Test in Task 2 and Task 3.
3. **New row via POST/bulk with `delivery: 0` from a manager** (sheet Initialize) must pass; `delivery: 5` must 403. Test in Task 2.
4. **Phone queue holding a delivery edit from before the rule** (queued offline, replayed after deploy) gets 403 → the queue must surface it as a failed item, not retry forever. Test in Task 6.
5. **Import with conflictMode `skip`** where the existing row's delivery matches the sheet → no violation; with `overwrite` and a different delivery from a manager → refused before any write. Test in Task 4.

---

### Task 1: Permission keys and role defaults

**Files:**
- Modify: `src/lib/rbac/features.ts` (the `inventory-history` actions ~L190–215; `ROLE_DEFAULTS` ~L1011)
- Test: `src/server/permissions/resolve-permissions.spec.ts`, `src/server/common/rbac-matrix.spec.ts` (locate with Grep; it must stay green)
- Seed: the `Feature` table seed that reads `FEATURES` (Grep `FEATURES` under `prisma/`) — ensure new keys land.

**Interfaces:**
- Produces: `EDIT_FIELD_KEYS: Record<'delivery'|'leftover'|'reject', PermissionKey>` exported from `features.ts`, mapping to the three keys.

- [ ] **Step 1: Failing test** — in `resolve-permissions.spec.ts`:
  `resolvePermissions('MANAGER', [], [])` contains `inventory-history:edit-leftover` and `:edit-reject`, not `:edit-delivery`; `'INVENTORY'` and `'ADMIN'` contain all three; a role override `{k:'inventory-history:edit-delivery', e:true}` for MANAGER adds it.
- [ ] **Step 2:** `npx jest src/server/permissions/resolve-permissions.spec.ts` → FAIL.
- [ ] **Step 3:** Add the three actions (labels `Edit delivery`, `Edit leftover`, `Edit reject`; descriptions `Type or correct the Delivery figure on the inventory sheet and import`, etc.), `EDIT_FIELD_KEYS`, and the role defaults per Global Constraints.
- [ ] **Step 4:** Run the spec plus `npx jest src/server/common` (rbac-matrix) → PASS. (minRole INVENTORY matches the existing write endpoints' floor; if the matrix spec maps actions to endpoints, map the three new keys to the same POST/PATCH endpoints as `:edit`.)
- [ ] **Step 5:** Commit `feat(rbac): per-field inventory edit keys`.

### Task 2: Server check on the inventory API

**Files:**
- Create: `src/server/inventory/field-edit-rights.ts`, `src/server/inventory/field-edit-rights.spec.ts`
- Modify: `src/server/inventory/inventory.controller.ts` (create, createBulk, updateBulk, update — pass `user.permissions`), `src/server/inventory/inventory.service.ts` (`create`, `createBulk`, `update`, `updateBulk`, `writeEntries`, `applyEdits` take `permissions: readonly string[]`)
- Test: `src/server/inventory/inventory.service.spec.ts`, new `src/server/inventory/inventory-field-rights.http.spec.ts` (pattern: copy the bootstrap of `branch.guard.http.spec.ts`)

**Interfaces:**
- Consumes: `EDIT_FIELD_KEYS`, `hasPermission` from `@/lib/rbac/features`.
- Produces:
  ```ts
  export type EditableField = 'delivery' | 'leftover' | 'reject';
  export interface FieldEditCandidate {
    productId: number; date: Date;
    delivery?: number; leftover?: number; reject?: number;
  }
  export interface StoredCounts { delivery: number; leftover: number; reject: number; leftoverCountedAt: Date | null }
  /** Fields this edit would change that `permissions` does not allow. */
  export function deniedFields(c: FieldEditCandidate, stored: StoredCounts | undefined, permissions: readonly string[]): EditableField[];
  /** Throws ForbiddenException (message per Global Constraints) on the first denied field. */
  export function assertFieldEditRights(items: Array<{ candidate: FieldEditCandidate; stored?: StoredCounts; productName?: string }>, permissions: readonly string[]): void;
  ```
  "Changed" means: field is not `undefined` AND (no stored row ? value !== 0 : value !== stored value) — plus, for `leftover`, stored `leftoverCountedAt === null` counts as changed.

- [ ] **Step 1: Failing unit tests** in `field-edit-rights.spec.ts`, with `MGR = ROLE_DEFAULTS.MANAGER`:
  - `deniedFields({delivery: 5}, undefined, MGR)` → `['delivery']`
  - `deniedFields({delivery: 0, leftover: 3}, undefined, MGR)` → `[]`
  - `deniedFields({delivery: 10, leftover: 2}, {delivery:10, leftover:0, reject:0, leftoverCountedAt:null}, MGR)` → `[]`
  - `deniedFields({delivery: 11}, {delivery:10,...}, MGR)` → `['delivery']`
  - `deniedFields({leftover: 0}, {..., leftover:0, leftoverCountedAt:null}, perms without edit-leftover)` → `['leftover']`
  - `assertFieldEditRights` throws `ForbiddenException` with message `You cannot change Delivery (product Pandesal, 2026-12-05).`
- [ ] **Step 2:** `npx jest src/server/inventory/field-edit-rights.spec.ts` → FAIL.
- [ ] **Step 3:** Implement. Date in the message via `toISOString().slice(0,10)` (dates are stored UTC-day).
- [ ] **Step 4:** Wire into `writeEntries` (after `before` is read, before the upsert loop, using `beforeByKey`) and `applyEdits` (after `existing` is read, using `beforeById`). Controllers pass `user.permissions ?? []`; change `@CurrentUser() user: { id: number }` to `RequestUser`.
- [ ] **Step 5:** Service spec: manager updateBulk with unchanged delivery + new leftover succeeds; changed delivery rejects and no row changed. HTTP spec: MANAGER token `PATCH /inventory/:id {delivery: n+1}` → 403; `{leftover: x}` → 200; ADMIN `{delivery: n+1}` → 200.
- [ ] **Step 6:** `npx jest src/server/inventory` → PASS.
- [ ] **Step 7:** Commit `feat(inventory): enforce per-field edit rights on the API`.

### Task 3: Desktop sheet honours edit rights

**Files:**
- Modify: `src/app/(app)/inventory/components/InventoryTableRow.tsx` (`numberCell`), `src/app/(app)/inventory/components/InventoryTypeTables.tsx` (thread `editableFields`), `src/app/(app)/inventory/details/page.tsx` (compute from `useAuth().user.permissions`), `src/components/sheet/useSheetNavigation.ts` only if non-editable cells are registered there
- Test: `src/app/(app)/inventory/components/InventoryTypeTables.spec.tsx`

**Interfaces:**
- Produces: `useEditableFields(): ReadonlySet<EditableField>` in `src/app/(app)/inventory/hooks/useEditableFields.ts` (reads `useAuth`, `EDIT_FIELD_KEYS`, `hasPermission`). Reused by Task 6.

- [ ] **Step 1: Failing test** — render tables with `editableFields = new Set(['leftover','reject'])`: Delivery cell has no `input` (renders the number as text), Leftover and Reject render `SheetInput`.
- [ ] **Step 2:** `npx vitest run "src/app/(app)/inventory/components/InventoryTypeTables.spec.tsx"` → FAIL.
- [ ] **Step 3:** Implement: a field not in the set renders the same read-only cell style as Total Stock and is skipped by keyboard navigation; the save payload omits fields the user cannot edit.
- [ ] **Step 4:** Run → PASS; `npm run test:web` → PASS.
- [ ] **Step 5:** Commit `feat(inventory): read-only cells for fields the user cannot edit`.

### Task 4: XLSX import respects the keys

**Files:**
- Modify: `src/server/inventory-import/inventory-import.service.ts` (`dryRunWorkbook`, `importWorkbook`, `upsertAccumulated` gets `permissions`), import preview UI that lists warnings (Grep `dryRun`/`preview` under `src/app/(app)/inventory-import`)
- Test: `src/server/inventory-import/inventory-import.service.spec.ts`

**Interfaces:**
- Consumes: `deniedFields`, `assertFieldEditRights` (Task 2).
- Produces: preview response gains `fieldRightsViolations: Array<{ sheetDate: string; product: string; field: EditableField }>` (empty when allowed).

- [ ] **Step 1: Failing tests:** manager workbook whose delivery differs from the stored row → `dryRunWorkbook(...).fieldRightsViolations` has one entry; `importWorkbook(..., 'overwrite')` throws `ForbiddenException` and writes nothing (no `ImportLog`); same workbook as ADMIN imports. With `'skip'` and an existing row, a skipped row yields no violation.
- [ ] **Step 2:** `npx jest src/server/inventory-import/inventory-import.service.spec.ts` → FAIL.
- [ ] **Step 3:** Implement: compute violations against existing rows in the dry run (it already reads existing by date via `fetchExistingByDate`); `importWorkbook` checks the full workbook *before* the first `upsertAccumulated`, and `upsertAccumulated` re-checks inside its transaction against `beforeByProduct`. Preview UI: when violations exist, show them in a destructive alert and disable Import.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(import): respect per-field inventory edit rights`.

### Task 5: InventorySheetSettings — storage + API

**Files:**
- Modify: `prisma/schema.prisma` (after `PayrollSettings`)
- Create: `prisma/migrations/<timestamp>_inventory_sheet_settings/migration.sql`, `src/server/inventory-sheet-settings/{inventory-sheet-settings.module.ts,.controller.ts,.service.ts,.service.spec.ts,dto/update-inventory-sheet-settings.dto.ts}`, `src/lib/inventory/sheetColumns.ts`
- Modify: `src/server/app.module.ts` (register), `src/lib/rbac/features.ts` (feature `inventory-sheet-settings`, ADMIN default), `src/lib/apiServices.ts`
- Read first: `src/server/payroll/payroll-settings.service.ts` (singleton upsert pattern), louella-architecture skill.

**Interfaces:**
- Produces in `src/lib/inventory/sheetColumns.ts` (import-free, shared by server + client):
  ```ts
  export const SHEET_COLUMNS = [...9 ids from Global Constraints] as const;
  export type SheetColumnId = (typeof SHEET_COLUMNS)[number];
  export const SHEET_COLUMN_LABELS: Record<SheetColumnId, string>; // 'Prev. Leftover', 'Delivery ₱', 'Adjustments', 'Total Stock', 'Stock ₱', 'Leftover ₱', 'Reject ₱', 'Sold', 'Revenue'
  ```
- API: `GET /api/v1/inventory-sheet-settings` → `{ hiddenColumns: SheetColumnId[], updatedAt: string | null }` (no row → `[]`, null). `PUT` body `{ hiddenColumns: SheetColumnId[] }` → same shape (deduplicated); 400 on any other id, including `delivery`/`leftover`/`reject`.
- Service: `get()`, `update(hidden: SheetColumnId[], userId: number)`.
- `apiServices`: `inventorySheetSettingsApi.get()`, `.update(hidden)`.

- [ ] **Step 1:** Schema: `model InventorySheetSettings { id Int @id @default(1); hiddenColumns String[] @default([]); updatedById Int?; updatedAt DateTime @updatedAt }`. Migration SQL by hand (`CREATE TABLE "InventorySheetSettings" (...)`), consistent with the PayrollSettings migration. `npm run prisma:generate`.
- [ ] **Step 2: Failing service tests:** `get()` with no row → `[]`; `update(['stockPeso','stockPeso'])` persists `['stockPeso']`; DTO (`@IsIn(SHEET_COLUMNS, { each: true })`) rejects `'leftover'` and `'bogus'`.
- [ ] **Step 3:** `npx jest src/server/inventory-sheet-settings` → FAIL; implement; → PASS.
- [ ] **Step 4:** Add the feature, nav entry and ADMIN default; `rbac-matrix` spec → PASS. Add `@RequireFeature('inventory-sheet-settings')` + `@Roles(ADMIN)` on `PUT` only.
- [ ] **Step 5:** Commit `feat(settings): inventory sheet column settings API`.

### Task 6: Settings page, sheet + phone apply the hidden columns

**Files:**
- Create: `src/app/(app)/settings/inventory-sheet/page.tsx`, `src/app/(app)/inventory/hooks/useSheetColumns.ts`
- Modify: `src/app/(app)/inventory/components/InventoryTypeTables.tsx` (header, subtotal filler counts L60–75 and L190–200), `InventoryTableRow.tsx`, `src/app/(app)/inventory/components/phone/CountSheet.tsx` (+ the phone count list row if it shows these figures), `src/lib/mobile/countQueue.ts` (403 → failed item), nav icon in `src/components/layout/navIcons.ts`
- Test: `InventoryTypeTables.spec.tsx`, `CountSheet.spec.tsx`, `src/lib/mobile/countQueue.spec.ts`

**Interfaces:**
- Consumes: Task 5 API + `SHEET_COLUMNS`/`SHEET_COLUMN_LABELS`; Task 3 `useEditableFields`.
- Produces: `useSheetColumns(): { isShown(id: SheetColumnId): boolean; isLoading: boolean }` — TanStack Query key `['inventory-sheet-settings']`, staleTime 5 min; while loading, everything shown.

- [ ] **Step 1: Failing tests:**
  - Tables with `hidden = ['stockPeso','deliveryPeso']`: those headers absent; subtotal row cell count equals header cell count (both single-day and range, with and without branch filter).
  - CountSheet with Delivery not editable: the Delivery figure shows as text, no stepper.
  - countQueue: a flush whose server answers 403 marks that item failed with the server message and does not retry it.
- [ ] **Step 2:** `npx vitest run` on those three specs → FAIL.
- [ ] **Step 3:** Implement. Existing conditions stay (`!isRange`, `hasBranchFilter`, `showRevenue`) AND `isShown(id)`. Derive the subtotal filler counts from the same visible-column list rather than hand-counted constants. Settings page: shadcn `Card` with one `Switch` per column (`SHEET_COLUMN_LABELS`), a note that Product, Delivery, Leftover and Reject are always shown and who may type them is set in Permissions, Save button → `inventorySheetSettingsApi.update`, toast on success/409. Load shadcn skill first.
- [ ] **Step 4:** `npm run test:web` → PASS; `npm run lint` → clean.
- [ ] **Step 5:** Commit `feat(inventory): admin-chosen sheet columns`.

### Task 7: E2E coverage + docs

**Files:**
- Modify: `e2e/full/inventory-sheet.spec.ts`, `e2e/full/inventory-import.spec.ts`, `e2e/pages/inventory-sheet.page.ts`
- Create: `e2e/full/inventory-sheet-settings.spec.ts`, `e2e/pages/inventory-sheet-settings.page.ts`
- Modify: `e2e/routes.ts` (new route in the sweep), `docs/superpowers/specs/2026-09-29-e2e-playwright-design.md` §8 rows, `AGENTS.md` (one paragraph under Architecture: "Inventory sheet columns")
- Read first: `.claude/skills/adding-e2e-coverage/SKILL.md`, `e2e/README.md`.

- [ ] **Step 1:** Specs:
  - settings: admin hides `Stock ₱` → manager's sheet has no `Stock ₱` header; admin restores it. No switch exists for Leftover.
  - sheet: manager sees Delivery as text (no input) and saves a Leftover; manager `request.patch('/api/v1/inventory/:id', {delivery: +1})` → 403; admin edits Delivery and saves.
  - import: manager previews a workbook with a changed delivery → violation alert, Import disabled.
- [ ] **Step 2:** `npm run e2e:db` then `npx playwright test e2e/full/inventory-sheet-settings.spec.ts e2e/full/inventory-sheet.spec.ts e2e/full/inventory-import.spec.ts` → PASS (if 54329 is reserved, see memory note: temp-move to 55432).
- [ ] **Step 3:** `npm run e2e:smoke` → PASS.
- [ ] **Step 4:** Commit `test(e2e): sheet columns and per-field edit rights`.

### Task 8: Full verification

- [ ] `npm run lint && npm run test && npm run build` → all pass.
- [ ] Prod rollout notes for the handoff (do NOT run against `.env` without the user): migration `prisma:deploy`; the `Feature` seed for new keys; check prod for MANAGER role overrides of `inventory-history:edit` that may need matching `edit-*` grants.

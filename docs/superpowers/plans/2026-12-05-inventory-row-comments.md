# Inventory Row Comments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Managers leave comment threads on inventory rows; admins read, reply, resolve, and are warned of open threads when reviewing a branch-day.

**Architecture:** New `InventoryComment` table plus `commentsResolvedAt/ById` on `Inventory`; "open" is a pure function of the latest comment time vs the resolve time. Endpoints live on the inventory controller (BranchGuard, scoped find → 404). The day sheet response carries per-row counts; branch-cash day/summary carry an open count. UI: a comment sheet opened from the Product cell (desktop) and a section in the phone CountSheet.

**Tech Stack:** Next.js 16, TanStack Query, NestJS 11, Prisma/Postgres, jest, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-05-inventory-row-comments-design.md`

## Global Constraints

- Keys: `inventory-history:comment` (MANAGER, INVENTORY, ADMIN; minRole INVENTORY), `inventory-history:resolve-comments` (ADMIN; minRole ADMIN). Register both in a migration, `prisma/seed-features.sql`, and the `features.spec.ts` migration list.
- Body: trimmed, 1–500 chars (`@IsString() @MaxLength(500)`, empty after trim → 400).
- Comments are never edited or deleted; no `deletedAt` on `InventoryComment`.
- Commenting is never blocked by a verified branch-day or any lock. Resolving is not either.
- Open comments warn, never block verify.
- Author shown by `email` (User has no name field) — spec said `name`; ruling in ledger.
- Migration SQL hand-written (`.env` is production).

## Review Focus

1. A comment posted to a row in another branch by a scoped manager → 404, and its existence is not revealed (Task 2 HTTP test).
2. A new comment after resolve reopens the thread; resolve with nothing open → 409 (Task 1 tests).
3. A comment whose body is only whitespace → 400, not an empty comment (Task 2 DTO test).
4. Phone without signal: posting fails visibly, the typed text is kept, nothing queued (Task 4 test).
5. Sheet with many rows: counts come from one grouped query, not one query per row (Task 2 test asserts a single `groupBy`).

---

### Task 1: Schema, keys and the open/resolved rule

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261205120000_inventory_comments/migration.sql`, `prisma/seed-features.sql`, `src/lib/rbac/features.ts`, `src/lib/rbac/features.spec.ts`, `src/server/common/utils/audit.util.ts` (Inventory audited fields add `commentsResolvedAt`), create `src/lib/inventory/comments.ts` + `comments.spec.ts`.

**Produces:** `isThreadOpen(latestCommentAt: Date | string | null, resolvedAt: Date | string | null): boolean` — true iff a comment exists and (resolvedAt null or latest > resolvedAt).

- [ ] Test `isThreadOpen`: (null,null)→false; (t,null)→true; (t1,t2 with t2>t1)→false; (t2,t1)→true; equal times→false.
- [ ] Implement; schema per spec (`InventoryComment` relations named `InventoryComments` / `InventoryCommentAuthor`; `@@index([inventoryId, createdAt])`); migration incl. FK, index, two Inventory columns, Feature rows; `npm run prisma:generate`.
- [ ] Keys + defaults; rbac-matrix exemption NOT needed (both keys go on decorators in Task 2). Run `npx jest src/server/permissions` and `npx vitest run src/lib` → PASS. Commit.

### Task 2: API

**Files:** create `src/server/inventory/inventory-comments.service.ts` + `.spec.ts`, `src/server/inventory/dto/create-inventory-comment.dto.ts`, `src/server/inventory/inventory-comments.http.spec.ts`; modify `inventory.controller.ts`, `inventory.module.ts`, `inventory.service.ts` (`findByDate`), `src/server/common/guards/rbac-matrix.spec.ts`, `src/lib/apiServices.ts`, `src/types/index.ts`.

**Produces:**
- `InventoryCommentsService.list(inventoryId, branchId?)`, `.create(inventoryId, body, userId, branchId?)`, `.resolve(inventoryId, userId, branchId?)`; `.countsFor(inventoryIds: number[]): Map<number, { commentCount: number; openComments: boolean }>` (one `groupBy` on `InventoryComment` by inventoryId with `_count` and `_max.createdAt`, plus the rows' `commentsResolvedAt`).
- `GET /inventory/:id/comments` → `InventoryCommentThread { comments: {id, body, createdAt, author: {id, email}}[]; resolvedAt: string|null; resolvedBy: string|null; open: boolean }`.
- `POST /inventory/:id/comments` `@Idempotent() @RequireFeature('inventory-history:comment') @Roles(INVENTORY)` → the comment.
- `POST /inventory/:id/comments/resolve` `@RequireFeature('inventory-history:resolve-comments') @Roles(ADMIN)` → the thread.
- `findByDate` rows gain `commentCount: number`, `openComments: boolean`.
- `inventoryApi.comments(id)`, `.addComment(id, body, idempotencyKey)`, `.resolveComments(id)`; types `InventoryComment`, `InventoryCommentThread`; `Inventory.commentCount?`, `Inventory.openComments?`.

- [ ] Service tests (mock prisma like `payroll-settings.service.spec.ts`): create trims and stores; resolve sets resolvedAt/ById and records audit; resolve when not open → `ConflictException`; row in other branch → `NotFoundException`; `countsFor` calls `groupBy` once.
- [ ] HTTP spec (pattern `inventory-field-rights.http.spec.ts`, `createValidationPipe`): MANAGER POST 201; body `'   '` → 400; body 501 chars → 400; MANAGER resolve → 403; ADMIN resolve → 201/200; scoped MANAGER `GET /inventory/:id/comments?branchId=5` → 403 (BranchGuard) and service called with their own branch otherwise.
- [ ] Implement; add three matrix rows. Run `npx jest src/server` → PASS. Commit.

### Task 3: Branch-cash warning

**Files:** `src/server/branch-cash/branch-cash-days.service.ts` (+spec), `src/types/index.ts`, `src/components/branch-cash/BranchCashPanel.tsx` or the admin review component under `src/app/(app)/branch-cash/_components` (+spec).

**Produces:** `CashDayView.openComments: number`, `CashSummaryRow.openComments: number`.

- [ ] Test: getDay counts open threads for that branch-day (one open, one resolved → 1); verify still succeeds with open comments; summary rows carry the count.
- [ ] UI test: review shows "1 product has open comments" with a link to `/inventory/details?branch=<id>&date=<d>` (use whatever query the sheet already reads; if none, plain `/inventory/details`); nothing shown at 0.
- [ ] Implement; `npx jest src/server/branch-cash` + `npx vitest run src/app/(app)/branch-cash src/components/branch-cash` → PASS. Commit.

### Task 4: Comment thread UI (desktop + phone)

**Files:** create `src/components/inventory/CommentThread.tsx` + `.spec.tsx` (shared thread + composer + resolve), `src/app/(app)/inventory/hooks/useInventoryComments.ts`; modify `InventoryTableRow.tsx` (comment button in the Product cell: `MessageSquare` icon + count, amber when open; opens a `ResponsiveDialog` with `CommentThread`), `phone/CountSheet.tsx` ("Comments (n)" section with `CommentThread`), `phone/CountList.tsx` (dot when open).

**Produces:** `useInventoryComments(inventoryId: number | null)` → `{ thread, add(body), resolve(), isPosting }`; on success invalidates `['inventory-comments', id]` and `['inventory']`.

- [ ] CommentThread tests: lists comments with author and time; composer hidden without `inventory-history:comment`; "Mark resolved" shown only with `:resolve-comments` and an open thread; a failed post keeps the typed text and shows the error (Review Focus 4); Send disabled for whitespace-only text.
- [ ] Row/phone tests: Product cell shows the count button with an accessible name `Comments (2), open`; CountList shows the open dot.
- [ ] Implement with shadcn (Textarea, Button, Badge). `npm run test:web`, `npm run lint`, `npx tsc --noEmit` → clean. Commit.

### Task 5: E2E + docs

**Files:** create `e2e/full/inventory-comments.spec.ts`; modify `e2e/pages/phone-count.page.ts` (comment helpers), docs §8 matrix rows for `/inventory/details` and `/branch-cash`, `AGENTS.md` (Branch cash + a short "Inventory row comments" paragraph).

- [ ] Spec: manager (phone) posts a comment on a row; admin opens the sheet → row button shows open; admin `/branch-cash` day shows the warning and can still verify; admin resolves; manager posts again → reopened. Plus a manager of another branch gets 404 via API on that row's comments.
- [ ] Run `npx playwright test --project=desktop-chromium e2e/full/inventory-comments.spec.ts` (and phone project if the spec uses the phone) → PASS. Commit.

### Task 6: Verification

- [ ] `npm run lint`, `npx tsc --noEmit`, `npm run test`, the changed e2e specs → green; ledger.

# Inventory row comments

Date: 2026-12-05 · Status: approved 2026-12-05
Follows: `2026-12-05-inventory-sheet-columns-design.md` (managers can no longer type Delivery).

## Why

Branch managers count leftover and reject but may not change Delivery. When
what arrived differs from the order, or any figure looks wrong, they need to say
so on that product's row, so the admin reviewing the day can correct it with the
manager's information in front of them.

## Goals

1. A **comment thread per inventory row** (one product, one branch, one day).
2. Managers comment on their own branch's rows, from the **phone count sheet**
   and the **desktop sheet**. Admins read and reply.
3. An admin **resolves** a thread once acted on; a later comment **reopens** it.
4. Admins **find** open threads: a marker on the sheet row, and an
   "open comments" count on the branch-day in `/branch-cash`.
5. Open comments **warn, never block** verifying a branch-day (decided).

## Non-goals

- Editing or deleting comments (they are a record; none is ever removed).
- Notifications (push, email), mentions, attachments.
- Comments on anything but inventory rows.

## Anti-goals

- A comment that silently changes a figure. Comments never write counts.
- A manager reading or writing another branch's comments.

## Approaches considered

- **A. `InventoryComment` table + resolve state on the `Inventory` row** — picked.
  Smallest change, real foreign key, mirrors `leftoverCountedAt`.
- B. Separate thread table + comment table — no current need for thread state
  beyond resolved.
- C. One generic comment table for any entity — loses the foreign key; nothing
  else needs comments yet.

## Design

### Data

```prisma
model InventoryComment {
  id          Int       @id @default(autoincrement())
  inventoryId Int
  authorId    Int
  body        String    // 1–500 chars, trimmed
  createdAt   DateTime  @default(now())
  inventory   Inventory @relation(fields: [inventoryId], references: [id])
  author      User      @relation(fields: [authorId], references: [id])
  @@index([inventoryId, createdAt])
}
// on Inventory:
commentsResolvedAt   DateTime?
commentsResolvedById Int?
```

- A thread is **open** when it has a comment newer than `commentsResolvedAt`
  (or any comment and `commentsResolvedAt` is null).
- No `deletedAt` on comments: they are never removed. A soft-deleted inventory
  row keeps its comments; they show again if the day is restored.

### Permissions (`src/lib/rbac/features.ts`, under `inventory-history`)

- `inventory-history:comment` — write a comment. Defaults: MANAGER, INVENTORY, ADMIN.
- `inventory-history:resolve-comments` — resolve a thread. Default: ADMIN.
- Reading comments follows reading the row (any authenticated user who can see
  that branch's sheet).

### API (inventory controller; BranchGuard + scoped find, other branch → 404)

- `GET  /inventory/:id/comments` → `{ comments: [{id, body, createdAt, author: {id, name}}], resolvedAt, resolvedBy }`
- `POST /inventory/:id/comments` `{ body }` → the comment. `@Idempotent()` (phones retry).
  `@RequireFeature('inventory-history:comment')`, `@Roles(INVENTORY)` floor — see note.
- `POST /inventory/:id/comments/resolve` → sets `commentsResolvedAt/ById`.
  `@RequireFeature('inventory-history:resolve-comments')`, `@Roles(ADMIN)`.
  Refused (409) when nothing is open.
- Writes run in a transaction with `recordChanges` (resolve audited on Inventory).
- Commenting is **not** blocked by a verified branch-day or any lock: a comment
  changes no figure.
- The day's sheet response (`GET /inventory/branch/:id/date`) adds per row
  `commentCount` and `openComments` (no bodies), so the sheet needs no extra calls.

Note on the role floor: `@Roles(INVENTORY)` matches the existing write endpoints;
MANAGER outranks INVENTORY, so managers pass.

### Branch cash

- `BranchCashDaysService.getDay` adds `openComments` (count of open threads in
  that branch-day). The admin review shows "N products have open comments" as a
  warning beside the existing figures. **Verify is not blocked.**
- The `/branch-cash` summary list shows the same count per day.

### UI

- **Desktop sheet:** the Product cell gets a small comment button with the count;
  amber when open. Clicking opens a side sheet with the thread, a text box
  (when the user holds `:comment`) and "Mark resolved" (when they hold
  `:resolve-comments` and the thread is open).
- **Phone count sheet:** a "Comments (n)" section under the counts with the
  thread and a text box; the count list row shows a comment dot when open.
  Posting needs signal (like adjustments), not the offline count queue: a
  comment is not a count.
- **Branch-cash review:** the open-comments warning links to the sheet for that
  branch and day.

## Tests

- Unit/service: open/resolved logic, reopen on new comment, resolve refused when
  nothing open, branch scoping 404, body bounds.
- HTTP: manager posts on own branch (201), other branch (404), manager resolve (403).
- RBAC matrix rows for the three endpoints; feature-key migration + seed.
- E2E: manager comments from the phone; admin sees the marker on the sheet and
  the warning on `/branch-cash`, verifies anyway, resolves; a new manager comment
  reopens it. Coverage table §8 updated.

## Left to the builder

- Exact component layout and copy within the shadcn patterns used nearby.
- Whether the comment side sheet reuses `ResponsiveDialog`.

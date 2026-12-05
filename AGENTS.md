<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Definition of done: e2e coverage

If your change alters anything a user can see or do — a page, label, button, figure, permission,
lock or business rule, **including a small tweak or a bug fix** — the task is **not done** until its
Playwright test is written **in the same change**: a new test for new or fixed behaviour, and an update
to any existing one your change breaks. Unit tests do not count.

- "I can't run it here" means report `not run`. It never means skip writing it.
- "It's small", "keep it tight" and "the demo is soon" are not exceptions, and neither is "I'll add it after".
- Steps and rules: `.claude/skills/adding-e2e-coverage/SKILL.md`. Read it before you finish.

End your final message with this line:
`E2E: <spec files added or changed> · matrix: <route/row> · run: <result, or "not run — <reason>">`
(or `E2E: none — <why no user can see the change>`).

# Louella — the application

This project is **one deployable**: the Next.js 16 frontend and the NestJS 11
API (in `src/server/`) build and ship together as a single Vercel project.
There is no separate backend service.

There is no mobile client: phones use this app's responsive layouts (the
Flutter app was dropped in September 2026). A deprecated copy of the API,
`louella-be`, may exist in an older checkout; nothing there runs. If a search
turns up a file in it, you are in the wrong folder.

## Development

```bash
npm run dev              # app + API on http://localhost:4000, API at /api/v1
npm run build            # prisma generate, then next build
npm run lint             # ESLint
npm run test             # vitest (frontend) + jest (server)
npm run test:web         # vitest only
npm run test:server      # jest only — the src/server suites
npm run prisma:migrate   # run pending migrations (dev)
npm run prisma:generate  # regenerate the Prisma client after schema changes
npm run prisma:deploy    # apply migrations to a deployed database
npm run e2e:db           # throwaway e2e Postgres (Docker, :54329)
npm run e2e:smoke        # the CI gate; `npm run e2e` runs everything, `e2e:stress` repeats
```

Run a single server test: `npx jest src/server/inventory/inventory.service.spec.ts`

Run the production build locally (the only way to reproduce deployed
behaviour — `next dev` forces `NODE_ENV=development`):

```bash
npm run build && npm start
```

> **Windows:** `prisma generate` fails with `EPERM ... query_engine-windows.dll.node`
> while a dev server holds the engine DLL. Stop the dev server first.

### E2E tests

`e2e/` is a Playwright suite that runs a production build on :4100 against a
throwaway database (`.env.e2e`, `louella_e2e` on :54329). It refuses to run
against anything else — **never point it at `.env`, which is production.** See
`e2e/README.md`; the coverage table is §8 of
`docs/superpowers/specs/2026-09-29-e2e-playwright-design.md`.

Changing what a user can see or do requires an e2e test in the same change — see
*Definition of done: e2e coverage* at the top of this file.

## Architecture

### Backend (`src/server/`)

The whole API is served by one Next.js catch-all route,
`src/app/api/v1/[...path]/route.ts`, which hands every request to Nest via
`src/server/nest-handler.ts` (this replaced `main.ts`) and
`src/server/http-bridge.ts` (Web ↔ Node request translation). Nest boots once
per serverless instance and is cached.

Standard NestJS module structure — each domain has a `*.module.ts`,
`*.controller.ts`, `*.service.ts`, and a `dto/` folder:

`auth`, `users`, `permissions`, `branches`, `products`, `inventory`,
`inventory-adjustments`, `inventory-import`, `production`, `production-orders`,
`materials`, `material-inventory`, `material-adjustments`, `recipes`, `sales`,
`suppliers`, `unit-conversions`, `dashboard`, `jobs`,
`employees`, `payroll`, `branch-cash`, `landing`

Plus infrastructure-only: `prisma`, `json_body`.

Key cross-cutting pieces in `src/server/common/`:
- `guards/jwt-auth.guard.ts` — applied globally; use `@Public()` to exempt an endpoint
- `decorators/` — `@Public()`, `@CurrentUser()`, `@Roles()`, `@Autofill()`
- `filters/` — global exception filter
- `config/env.validation.ts` — fail-fast boot check for `DATABASE_URL` and both JWT secrets

**Auth flow:** JWT access token (15 min) via `Authorization: Bearer`. The
access token lives **only in memory** (`src/lib/tokenStore.ts`) — deliberately
never in `localStorage`/`sessionStorage`, so XSS cannot read a live bearer
token. The refresh token is an **HttpOnly cookie**, hashed at rest in the
`RefreshToken` table. Endpoints: `POST /api/v1/auth/login`, `/refresh`,
`/logout`, `GET /auth/me`.

**Authorization asymmetry, by design:** list/read endpoints are generally open
to any authenticated user (`@Get()` with no `@Roles`), while writes carry
`@Roles(UserRole.MANAGER)` and admin surfaces carry `@Roles(UserRole.ADMIN)`.
Sidebar filtering is navigation UX, *not* a security boundary — a viewer can
read the catalog and operational data directly from the API.

**Exception: payroll.** `employees`, `job-roles`, `absences` and `payroll`
controllers carry `@Roles(UserRole.ADMIN)` and their feature key at the class
level, reads included. `rbac-matrix.spec.ts` and `payroll.authz.http.spec.ts`
pin this.

**Database:** PostgreSQL (Supabase) via Prisma. All soft-deletes use
`deletedAt DateTime?`. No record in any operational table should ever be
hard-deleted by application code.

### Timezone: pin it, never rely on the process zone

**Vercel reserves the `TZ` environment variable and refuses to set it**, so
functions always run in UTC. Cloud Run allowed `TZ=Asia/Manila`; Vercel does
not. Every date boundary must resolve the zone explicitly:

```ts
new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date())
```

`en-CA` is what yields `YYYY-MM-DD`. A `getFullYear()/getMonth()/getDate()`
reading is wrong from 16:00–23:59 UTC — which is **00:00–08:00 Manila**, the
early-morning baking shift. Never derive a date from the system clock here.

### Jobs: on-demand, no scheduler

**There is no cron and no scheduler.** `@nestjs/schedule` cannot fire on
serverless, and the old `onModuleInit` backfill re-ran on every cold start.
Instead `AutofillOnDemandService` + `AutofillInterceptor` top up today's rows
when an endpoint marked `@Autofill(...)` is read (inventory, production,
material inventory). It is memoised (5 min/instance), in-flight deduplicated,
capped at 7 days of catch-up, and never throws. Runs are recorded in `JobRun`
with `trigger: 'auto'`. See `docs/DEPLOYMENT.md`.

`POST /api/v1/jobs/autofill-range` (MANAGER) closes a gap wider than the cap.

### Payroll

Admin-only. Spec: `docs/superpowers/specs/2026-09-24-payroll-design.md`.

- **Cutoffs** are the 1st–15th and 16th–last day, Manila calendar
  (`src/lib/payroll/cutoff.ts`). `periodStart` identifies one.
- **Pay = daily rate × days worked + holiday pay + additions − deductions.** Everyone is present on every non-rest working day unless an `Absence` says otherwise. Rates are dated history (`EmployeeRate`); a mid-cutoff raise splits basic pay.
- **Holidays** (spec: `docs/superpowers/specs/2026-09-29-payroll-holidays-design.md`)
  are admin-set per date (`Holiday`, REGULAR or SPECIAL, open unless closed).
  Worked → daily rate × the type's multiplier (`PayrollSettings`, Settings →
  Payroll, drafts only); absent or closed on a scheduled day → nothing; rest
  day → 100%, or the multiplier if marked worked (`HolidayRestDayWork`).
  Holidays and marks lock with their cutoff.
- **Recurring deductions** (SSS, PhilHealth, Pag-IBIG…) are monthly amounts,
  taken on the 1–15 cutoff only. Employer shares are recorded, never deducted.
- **One function computes pay:** `src/server/payroll/compute-payslip.ts`. The
  live draft and finalize both call it.
- **Drafts are never stored.** Finalize writes a frozen `PayrollRun` +
  `Payslip` + `PayslipLine` snapshot. Fix a mistake by voiding the run (kept,
  status `VOIDED`) and finalizing again — never by editing a run.
- **Finalized cutoffs are locked.** Absence, adjustment and skip writers call
  `assertCutoffOpen` (advisory lock namespace 4; stock chains use 1–3).
  Employee-wide inputs (rates, rest days, hire/separation, recurring
  deductions) take `lockEmployeeInputs` exclusive; finalize takes it shared.
  Hire/separation changes that cross a finalized cutoff are refused
  (`assertNoFinalizedRunBetween`); rest days are not dated history, so a change
  that would turn a recorded absence into a rest day is refused.
- Job role (`JobRole`) is not access level (`UserRole`). An employee's login is
  optional (`Employee.userId`) and can be at most `MANAGER` from that screen.

### Branch cash

Spec: `docs/superpowers/specs/2026-09-24-branch-cash-design.md`.

- **The bottom of the paper sheet.** Managers record drawer expenses (by
  admin-managed `ExpenseCategory`), vale (cash advances, per `Employee`) and the
  counted cash on `/inventory/details`; admins review and verify on
  `/branch-cash`.
- **Sales comes from `SalesService`**, never recomputed here, so the figure
  matches the sales page.
- **A verified branch-day is locked** (expenses, vale, counted cash) until an
  admin reopens it. Writers take advisory lock namespace **5**. Inventory is
  never locked; a sales change after verification shows as drift.
- **Vale is deducted by payroll automatically.** `computePayslip` reads
  `BranchVale` rows in the cutoff; nothing is copied. A vale in a finalized
  cutoff cannot change (`assertCutoffOpen`), and employee date changes that
  would leave a vale outside employment are refused.
- Managers get `branch-cash` + `:create/:edit/:delete`; only admins get
  `:verify` and `:categories`.

### Landing page

Spec: `docs/superpowers/specs/2026-09-24-landing-page-cms-design.md`.

- **One JSON document, validated by Zod** (`src/lib/landing/schema.ts`), shared
  by the API, the editor and the public page. `LandingPage` (singleton, id 1)
  holds `draft` and `published`; every publish appends a `LandingRevision`
  (never deleted — restoring copies one into the draft).
- **Featured breads and branch cards store ids only.** Names, prices and
  addresses come live from `Product` / `Branch` (`src/lib/landing/resolve.ts`);
  inactive or deleted ones are skipped on the site and flagged in the editor.
- **The public page does not boot Nest.** `src/app/page.tsx` reads through a
  plain PrismaClient in `src/server/landing/published-landing.ts`, cached with
  `unstable_cache` (tag `landing`, 5 min). Publish revalidates the tag. If the
  database is unreachable it renders the built-in defaults, never an error.
- **Images live in Supabase Storage**, public bucket `landing` (created on
  first upload). The API signs an upload URL with `SUPABASE_SERVICE_ROLE_KEY`;
  the browser PUTs the file directly. Saved content may only reference that
  bucket or `/assets/`. `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are needed
  for uploads only — the rest of the API boots without them.
- Editor: Settings → Landing Page (`/settings/landing`), feature key `landing`,
  `@Roles(ADMIN)` on every write.

### Inventory sheet columns and edit rights

Spec: `docs/superpowers/specs/2026-12-05-inventory-sheet-columns-design.md`.

- **Who may type each count** is a permission: `inventory-history:edit-delivery`,
  `:edit-leftover`, `:edit-reject`. Managers get leftover + reject; INVENTORY
  (the kitchen) and ADMIN get all three. Delivery otherwise comes from
  finalized production orders.
- **Enforced in the write**, not by a decorator: `src/server/inventory/field-edit-rights.ts`
  refuses a *changed* value (an unchanged resend passes) on every inventory
  writer and on the XLSX import, inside the transaction.
- **Which columns show** is one app-wide setting, `InventorySheetSettings`
  (Settings → Inventory Sheet, admin). Product, Delivery, Leftover and Reject
  are always shown. Header, rows and subtotal render from
  `visibleSheetColumns` (`src/lib/inventory/sheetColumns.ts`); the phone
  follows only Stock ₱, Sold and Revenue. Its e2e runs in the serial
  `global-settings` project.

### Inventory row comments

Spec: `docs/superpowers/specs/2026-12-05-inventory-row-comments-design.md`.

- **How a manager flags what they may not change** (a short delivery): a
  thread of `InventoryComment`s on the row, from the phone or the sheet.
  Comments never change a figure and are never edited or deleted, so no lock
  or verified day blocks them.
- **Open** = a comment newer than `Inventory.commentsResolvedAt`
  (`isThreadOpen`, `src/lib/inventory/comments.ts`); an admin resolves
  (`inventory-history:resolve-comments`), a later comment reopens.
- The day sheet carries `commentCount`/`openComments` per row (merged in the
  controller after the cached read). Branch-cash shows open threads as a
  **warning; verify is never blocked**.

### Known serverless trade-offs

- **Rate limiting is per-instance.** `ThrottlerModule` keeps its bucket in
  memory, so the limit applies per lambda, not globally.
- **The 45s cache is per-instance**, so the impact is a lower hit rate, not
  staleness beyond the TTL. `CACHE_ENABLED=false` disables it.
- **Branch scoping must survive Express 5.** `req.query` is a re-parsing
  getter, so assigning into it is silently discarded. `BranchGuard` replaces
  the property instead; anything else that rewrites query values must do the
  same. `branch.guard.http.spec.ts` is the test that catches a regression —
  mocked-request unit tests cannot.

### Frontend

State and data:
- **TanStack Query** for all server state / API calls
- **Zustand** for client-side global state
- **AuthContext** (`src/contexts/AuthContext.tsx`) — wraps the app, exposes
  `useAuth()`, and re-mints the access token from the HttpOnly cookie on load

API layer: all calls go through `src/lib/apiServices.ts` (typed wrappers around
the axios instance in `src/lib/api.ts`, which auto-refreshes on 401). The base
URL is the relative `/api/v1` — same origin. **Leave `NEXT_PUBLIC_API_URL`
unset**; setting it re-introduces a split that no longer exists, and it is
inlined at build time.

UI: shadcn/ui components in `src/components/ui/`. Layout shell in
`src/components/layout/`. Editable tables use the shared spreadsheet module in
`src/components/sheet` + `src/lib/sheet`.

Phones (below `md`) get their own views of `/inventory/details` (count list +
product sheet), `/production/orders` (cards + order form) and `/production`
(board list + yield/branch sheet), plus a bottom tab bar. Specs:
`docs/superpowers/specs/2026-10-16-mobile-count-and-orders-design.md`,
`docs/superpowers/specs/2026-10-25-phone-production-board-design.md`.
Only the kitchen (`production:create` + `all-branches`) edits the phone board; its
saves go through `src/lib/mobile/boardQueue.ts`, which refuses to overwrite a
figure that changed on the server while the phone was offline.
Both views of a page share one data hook (`useInventoryDay`, `useOrderForm`) and
the row figures in `src/lib/inventory/rowFigures.ts`. Phone count saves go
through a per-user `localStorage` queue (`src/lib/mobile/countQueue.ts`) so a
dropped signal never loses a count; order drafts are kept the same way.

Route structure mirrors backend modules (`/inventory`, `/production`,
`/materials`, …).

## Domain context

Louella Bakery inventory management. The **inventory** and **production**
modules are the most business-critical — the bakery previously used printed
Excel sheets and these modules replace that workflow entirely.

Key domain rules (the original `PROJECT_SPEC.md` is gone; these, plus the
decisions recorded at the end of `audit-findings.md`, are the spec):

- **Sold is derived, never recorded:** `quantity + delivery + Σadj − leftover
  − reject` (`src/lib/inventory/metrics.ts`). There is no POS or returns table.
- **Expenses and vale are not sales.** They are recorded per branch per day in
  `branch-cash` and only change the *expected cash*:
  `sales − expenses − vale` (`src/server/branch-cash/compute-cash-day.ts`).
  Sales, revenue and the dashboard are unaffected.
- **Opening stock always equals the previous day's close**, for finished goods
  and material cards alike. Every stock writer keeps this true through
  `src/server/common/utils/stock-chain.ts`, inside its own transaction, after
  taking the chain's advisory lock. Never write `quantity` or a card's opening
  any other way. `scripts/repair-stock-chains.ts` repairs history.
- **Leftover carries forward and is still sellable; waste means rejects only.**
- **A leftover is a count only once entered** (`Inventory.leftoverCountedAt`).
  Until then the day's close is derived (opening + delivery + Σadj − reject)
  and it has sold nothing. `isAutoGenerated` only means "created by autofill".
  Sales `settled`, the revenue page and branch-cash show uncounted rows, and a
  cash day with any cannot be verified.
- **Equipment is counted, not sold.** `Product.isEquipment` (Miscellaneous only:
  trays, freezer, estante…) stays on the sheet like the paper one. A day nobody
  counts carries yesterday's count and is *settled*, so it never blocks a cash
  day; a lower count is shown as missing and, by the client's choice, charged
  to the drawer at the item's price like a sale. Equipment is never ordered,
  produced, suggested or shown on the landing page.
- **Several production orders for one product and day add up**; finalizing
  one adds to kitchen yield and branch delivery and consumes materials.
- **Transfers need the receiving branch to accept.** Sending books the
  sender's PULL_OUT at once; the receiver's PULL_IN exists only after accept.
  An accepted transfer is immutable on both sides; a correction is a transfer
  back. Pull-outs are capped by on-hand less rejects and any counted leftover.
- **Past days use that day's recipe and prices** (`RecipeVersion`,
  `MaterialPriceHistory`, `ProductPriceHistory`; see
  `common/utils/recipe-version.util.ts`). Every price and recipe change is
  dated to the Manila day.
- The suggestion feature must use real historical sales data, never hardcoded
  estimates
- No record in the audit trail (production orders, adjustments) can ever be
  hard-deleted — cancelled orders get status `cancelled`
- Branch managers see only their own branch's data

## Gotchas

- **Next.js 16** has breaking API changes — don't rely on patterns from earlier
  versions
- After any `prisma/schema.prisma` change, run `npm run prisma:generate` **in
  this folder**
- The `AdjustmentType` enum (`PULL_IN` / `PULL_OUT` / `ANOMALY`) is shared
  between `InventoryAdjustment` and `MaterialAdjustment`
- Material and recipe quantities are `numeric(14,4)`, factors `numeric(18,9)`,
  prices `numeric`. Prisma returns them as `Decimal`: read through `num()`, round
  quantities with `q4()` before writing, and add money in centavos
  (`common/utils/decimal.util.ts`). `DecimalInterceptor` sends every Decimal
  as a JSON number; the DTOs reject more decimals than the column holds
- `UnitConversion` always stores both directions (e.g. KG→G and G→KG) as
  separate rows
- `MaterialInventory` has **no `branchId`** on purpose — stock is tracked
  globally for the central kitchen. Do not add one
- The XLSX import never stores the uploaded file. It parses in memory and
  writes rows; `ImportLog` keeps only `fileName` + SHA-256 `fileHash` (used to
  reject duplicate imports), so an imported spreadsheet cannot be re-downloaded

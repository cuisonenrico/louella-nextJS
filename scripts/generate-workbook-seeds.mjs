// scripts/generate-workbook-seeds.mjs
//
// Turns one bakery workbook into SQL seed files that write straight to the
// database: catalog, price history, import aliases and the daily inventory.
// Reads the workbook only; never touches a database.
//
//   node scripts/generate-workbook-seeds.mjs <workbook.xlsx> --tag <tag> --through <YYYY-MM-DD> [--out prisma]
//
//   --tag      suffix for the four output files, e.g. oct2026
//   --through  last day to take inventory from. Day sheets after it are
//              ignored (unused template tabs, or a stray entry on a future day)
//
// Writes, in run order:
//   seed-products-<tag>.sql               Product (TRUNCATE ... CASCADE)
//   seed-product-price-history-<tag>.sql  ProductPriceHistory
//   seed-product-aliases-<tag>.sql        ProductAlias
//   seed-inventory-<tag>.sql              Inventory for the workbook's branch
//
// Rows are read exactly as InventoryImportService reads them (column A label,
// B price, C delivery, E leftover, the date column for reject, "Yesterday LO"
// for opening), so a seeded day equals what the in-app import would write.
//
// NAMING RULE (temporary, until the bakery renames its own sheet labels):
//   A label that appears at more than one price is more than one product. Each
//   gets the price appended — "Spanish Bread ₱5", "Spanish Bread ₱8" — so the
//   names are unique in the app. The price used is the one the row carries on
//   most days, so a one-off price on a single day does not rename anything.
//   A label repeated at the SAME price is one product listed twice; its rows
//   are summed, as the importer does — UNLESS it is in SPLIT_BY_PAGE below.
//   Pandesal on page 1 is the morning delivery and on page 2 the afternoon
//   one: the client keeps them as "Pandesal AM" and "Pandesal PM" (2026-12-02),
//   with page-scoped aliases so the sheet's bare "Pandesal" still imports.
//   Aliases map the original labels back to the renamed products, so this
//   same workbook layout still imports through the app.

import * as XLSX from 'xlsx';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// ── args ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && /\.xlsx$/i.test(a));
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const TAG = opt('tag');
const THROUGH = opt('through');
const OUT = opt('out', 'prisma');
if (!file || !TAG || !/^\d{4}-\d{2}-\d{2}$/.test(THROUGH ?? '')) {
  console.error(
    'usage: node scripts/generate-workbook-seeds.mjs <workbook.xlsx> --tag <tag> --through <YYYY-MM-DD> [--out prisma]',
  );
  process.exit(2);
}
const fail = (msg) => {
  console.error(`ABORT: ${msg}`);
  process.exit(1);
};

// ── parsing: mirrors src/server/inventory-import ─────────────────────────
const IGNORED = new Set([
  'estante', 'freezer', 'ref', 'trays', 'board stand', 'thongs', 'plancha',
  'wooden estante/cab', 'ref-type chiller', 'cake chiller (c2)',
]);
function isSkippable(label) {
  const s = label.trim();
  if (!s) return true;
  if (/^page\s+\d+$/i.test(s)) return true;
  if (/^(products|total|summary|pullout|pullin|actual\s+sales|short\s*\/\s*over|notes:|vale:|bote:)$/i.test(s)) return true;
  if (/^(l\/o start|add: delivery|less: reject|less: out|less: l\/o end)$/i.test(s)) return true;
  if (/^expected sales\b/i.test(s)) return true;
  if (/^0(\.0+)?$/.test(s)) return true;
  return false;
}
const toNum = (v) =>
  v === null || v === undefined || v === ''
    ? null
    : parseFloat(String(v).trim().replace(/[^\d.\-]/g, ''));
const count = (v) => {
  const n = toNum(v);
  return n === null || Number.isNaN(n) ? 0 : Math.round(n);
};
const price = (v) => {
  const n = toNum(v);
  return n === null || Number.isNaN(n) ? null : n;
};
// Labels the bakery lists on several pages as separate products, named per
// page. `type` overrides the page's type (Pandesal PM sits on the cake page
// but is bread).
const SPLIT_BY_PAGE = {
  pandesal: { names: { 1: 'Pandesal AM', 2: 'Pandesal PM' }, type: 'BREAD' },
};
const typeFor = (page, section) =>
  section === 'bote'
    ? 'MISCELLANEOUS'
    : ({ 1: 'BREAD', 2: 'CAKE', 3: 'SPECIAL' }[page] ?? 'MISCELLANEOUS');

const wb = XLSX.read(readFileSync(file));
const sheets = [];
const branches = new Set();
for (const name of wb.SheetNames) {
  if (!/^Day\s*(0|\(\d+\))$/i.test(name)) continue;
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' });

  let dateKey = null;
  let ylo = null;
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) {
      if (!dateKey && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(k)) dateKey = k;
      if (!ylo && typeof v === 'string' && v.trim().toLowerCase() === 'yesterday lo') ylo = k;
    }
    // "BRANCH:" sits in one cell, the branch name in the next.
    const vals = Object.values(r);
    const bi = vals.findIndex((v) => typeof v === 'string' && v.trim().toUpperCase() === 'BRANCH:');
    if (bi >= 0 && String(vals[bi + 1] ?? '').trim()) branches.add(String(vals[bi + 1]).trim());
  }
  if (!dateKey) fail(`sheet "${name}" has no date header`);
  const [m, d, y] = dateKey.split('/').map(Number);
  const date = new Date(Date.UTC(y < 100 ? 2000 + y : y, m - 1, d)).toISOString().slice(0, 10);
  // Unused template tabs resolve their date to 1999-12-31.
  if (Number(date.slice(0, 4)) < 2020) continue;

  let section = 'main';
  let page = 1;
  let actualCash = null; // "ACTUAL SALES": the cash counted in the drawer
  const items = [];
  for (const r of rows) {
    const raw = r['PAGE 1'];
    // "1.5" (the 1.5 L drink) is a NUMBER cell. The in-app importer skips
    // non-string labels and so loses that product; here it is kept. Blank
    // formula rows read as 0 and are dropped by isSkippable.
    if (typeof raw !== 'string' && typeof raw !== 'number') continue;
    const label = String(raw).trim();
    if (/^bote:$/i.test(label)) section = 'bote';
    else if (/^page\s+\d+$/i.test(label) || /^total$/i.test(label)) section = 'main';
    const pm = /^page\s+(\d+)$/i.exec(label);
    if (pm) page = Number(pm[1]);
    if (/^actual\s+sales$/i.test(label)) actualCash = price(r['__EMPTY']);
    if (isSkippable(label) || IGNORED.has(label.toLowerCase())) continue;
    items.push({
      label,
      price: price(r['__EMPTY']),
      page,
      section,
      quantity: ylo === null ? 0 : count(r[ylo]),
      delivery: count(r['__EMPTY_1']),
      leftover: count(r['__EMPTY_3']),
      reject: count(r[dateKey]),
    });
  }
  sheets.push({ name, date, items, actualCash });
}
sheets.sort((a, b) => a.date.localeCompare(b.date));
if (branches.size !== 1) fail(`expected one BRANCH: on every sheet, found [${[...branches].join(', ')}]`);
const BRANCH = [...branches][0];

const inRange = sheets.filter((s) => s.date <= THROUGH);
if (inRange.length === 0) fail(`no day sheet on or before ${THROUGH}`);
const layout = (s) => s.items.map((i) => `${i.label}|${i.section}|${i.page}`).join('\n');
for (const s of inRange) {
  if (layout(s) !== layout(inRange[0])) fail(`"${s.name}" lists products in a different order — this generator maps rows by position`);
  const noPrice = s.items.find((i) => i.price === null);
  if (noPrice) fail(`"${s.name}" row "${noPrice.label}" has no price`);
}
// A day counts as data only when something besides the carried opening is
// filled in — the importer's own rule (hasNonZeroCounts).
const dataSheets = inRange.filter((s) => s.items.some((i) => i.delivery || i.leftover || i.reject));
const skippedAfter = sheets.filter((s) => s.date > THROUGH && s.items.some((i) => i.delivery || i.leftover || i.reject));
if (dataSheets.length === 0) fail('no day sheet carries any counts');
// A first day with no opening stock at all ("Yesterday LO" blank throughout)
// cannot yield per-product sales: every row would read as delivery − leftover
// − reject, mostly negative. Such a day is the OPENING COUNT: it is not seeded,
// and its leftovers reach the next day as that day's opening (the next sheet's
// "Yesterday LO" points at them). Decision 2026-11-10 for Oct30-Nov13-2026.
let openingDay = null;
if (dataSheets[0].items.every((i) => i.quantity === 0)) {
  openingDay = dataSheets.shift();
  if (dataSheets.length === 0) fail('the only day with counts has no opening stock');
}

// ── products ──────────────────────────────────────────────────────────────
const cents = (p) => Math.round(p * 100);
const peso = (p) => (Number.isInteger(p) ? `₱${p}` : `₱${p.toFixed(2)}`);
const positions = inRange[0].items.map((it, pos) => {
  // The price this row carries on most days; ties go to the earliest.
  const tally = new Map();
  for (const s of inRange) {
    const c = cents(s.items[pos].price);
    tally.set(c, (tally.get(c) ?? 0) + 1);
  }
  const usual = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0] / 100;
  return { pos, label: it.label, page: it.page, section: it.section, usual };
});

const byLabel = new Map();
for (const p of positions) {
  const k = p.label.toLowerCase();
  if (!byLabel.has(k)) byLabel.set(k, []);
  byLabel.get(k).push(p);
}

const products = []; // in sheet order
const productOfPos = new Map();
const renamed = [];
for (const p of positions) {
  if (productOfPos.has(p.pos)) continue;
  const splitRule = SPLIT_BY_PAGE[p.label.toLowerCase()];
  if (splitRule) {
    const name = splitRule.names[p.page];
    if (!name) fail(`"${p.label}" appears on page ${p.page}, which SPLIT_BY_PAGE does not name`);
    if (p.section !== 'main') fail(`"${p.label}" in the Bote: block cannot be split by page`);
    const product = {
      id: products.length + 1,
      name,
      label: p.label,
      section: p.section,
      page: p.page,
      type: splitRule.type ?? typeFor(p.page, p.section),
      positions: [p.pos],
    };
    products.push(product);
    productOfPos.set(p.pos, product);
    continue;
  }
  const group = byLabel.get(p.label.toLowerCase());
  const prices = new Set(group.map((g) => cents(g.usual)));
  const split = prices.size > 1;
  const members = group.filter((g) => cents(g.usual) === cents(p.usual));
  if (new Set(members.map((g) => g.section)).size > 1) {
    fail(`"${p.label}" sits in the main body and the Bote: block at the same price ${p.usual}; price cannot name them apart`);
  }
  const product = {
    id: products.length + 1,
    name: split ? `${p.label} ${peso(p.usual)}` : p.label,
    label: p.label,
    section: p.section,
    type: typeFor(p.page, p.section),
    positions: members.map((g) => g.pos),
  };
  products.push(product);
  for (const g of members) productOfPos.set(g.pos, product);
  if (split) renamed.push(product);
}
const names = new Set(products.map((p) => p.name.toLowerCase()));
if (names.size !== products.length) fail('product names are not unique after renaming');

// Price history, from the first listed position of each product.
for (const prod of products) {
  const lead = prod.positions[0];
  prod.history = [];
  for (const s of inRange) {
    const pr = s.items[lead].price;
    const last = prod.history[prod.history.length - 1];
    if (!last || cents(last.price) !== cents(pr)) prod.history.push({ price: pr, effectiveAt: s.date });
    for (const other of prod.positions.slice(1)) {
      if (cents(s.items[other].price) !== cents(pr)) {
        fail(`"${prod.label}" rows merged as one product disagree on price on ${s.date}`);
      }
    }
  }
  prod.price = prod.history[prod.history.length - 1].price;
}

// Aliases: every label that now belongs to more than one product.
const aliases = [];
for (const [k, group] of byLabel) {
  const prods = [...new Set(group.map((g) => productOfPos.get(g.pos)))];
  if (SPLIT_BY_PAGE[k]) {
    const pages = group.map((g) => g.page);
    if (new Set(pages).size !== pages.length) fail(`"${k}" is listed twice on one page; a page alias cannot tell them apart`);
    for (const prod of prods) aliases.push({ label: k, section: 'main', priceHint: null, page: prod.page, product: prod });
    continue;
  }
  if (prods.length < 2) continue;
  for (const section of ['main', 'bote']) {
    const inSection = prods.filter((p) => p.section === section);
    if (inSection.length === 0) continue;
    if (inSection.length === 1) {
      aliases.push({ label: k, section, priceHint: null, page: null, product: inSection[0] });
      continue;
    }
    // Several products under one label in one section: separate by every
    // price each was ever sold at. Any overlap means price cannot decide.
    const owner = new Map();
    for (const prod of inSection) {
      for (const s of inRange) {
        for (const pos of prod.positions) {
          const c = cents(s.items[pos].price);
          if (owner.has(c) && owner.get(c) !== prod) {
            fail(`"${prod.label}" is listed at ${c / 100} for two different products; price cannot tell them apart`);
          }
          owner.set(c, prod);
        }
      }
    }
    for (const [c, prod] of [...owner.entries()].sort((a, b) => a[1].id - b[1].id || a[0] - b[0])) {
      aliases.push({ label: k, section, priceHint: c / 100, page: null, product: prod });
    }
  }
}

// Inventory: per data day, per product, summed over its rows.
const inventory = [];
for (const s of dataSheets) {
  for (const prod of products) {
    const c = { quantity: 0, delivery: 0, leftover: 0, reject: 0 };
    for (const pos of prod.positions) {
      const it = s.items[pos];
      c.quantity += it.quantity;
      c.delivery += it.delivery;
      c.leftover += it.leftover;
      c.reject += it.reject;
    }
    inventory.push({ date: s.date, product: prod, ...c });
  }
}
// Opening must equal the previous day's leftover, or the app's carry-forward
// would rewrite it and the seeded days would not match the sheet. The opening
// day is checked too: its leftovers must be exactly the first seeded opening.
const leftoversOf = (s) =>
  new Map(products.map((p) => [p.id, p.positions.reduce((n, pos) => n + s.items[pos].leftover, 0)]));
const chain = openingDay ? [openingDay, ...dataSheets] : dataSheets;
for (let i = 1; i < chain.length; i++) {
  const prev = leftoversOf(chain[i - 1]);
  for (const r of inventory.filter((x) => x.date === chain[i].date)) {
    if (r.quantity !== prev.get(r.product.id)) {
      fail(`${r.date} "${r.product.name}" opens at ${r.quantity} but ${chain[i - 1].date} closed at ${prev.get(r.product.id)}`);
    }
  }
}

// ── SQL ───────────────────────────────────────────────────────────────────
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const money = (n) => n.toFixed(2);
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - s.length));
const src = basename(file);
const firstDay = dataSheets[0].date;
const lastDay = dataSheets[dataSheets.length - 1].date;
const nameW = Math.max(...products.map((p) => q(p.name).length)) + 1;
const regenerate = `node scripts/generate-workbook-seeds.mjs ${src} --tag ${TAG} --through ${THROUGH}`;

const renamedList = renamed.map((p) => `--   ${pad(p.name, 26)} ${p.section === 'bote' ? 'Bote: block' : `page ${inRange[0].items[p.positions[0]].page}`}`).join('\n');
const splitList = products
  .filter((p) => p.page !== undefined)
  .map((p) => `--   ${pad(p.name, 26)} page ${p.page}`)
  .join('\n') || '--   (none)';
const mergedList = products
  .filter((p) => p.positions.length > 1)
  .map((p) => `--   ${p.name} (listed ${p.positions.length} times at the same price; rows summed)`)
  .join('\n') || '--   (none)';

const productsSql = `-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Product Catalog Seed
-- Source: ${src}. GENERATED — do not edit by hand. Regenerate with:
--   ${regenerate}
--
-- Owns: Product. Run FIRST of the four ${TAG} files.
--
-- ⚠ TRUNCATE ... CASCADE wipes every table that references Product: Inventory
-- (and its adjustments), Production, ProductionOrderItem, Recipe/RecipeItem,
-- ProductPriceHistory and ProductAlias. Run it only on a database whose
-- operational data you mean to replace with this workbook.
--
-- ORDER: id = sortOrder = the row's position on the day sheet, so the app
-- lists products exactly as the printed sheet does. Page 1 -> BREAD, page 2 ->
-- CAKE, page 3 -> SPECIAL, the "Bote:" block and page 4 -> MISCELLANEOUS.
--
-- NAMING RULE (temporary, until the bakery renames these on its own sheets):
-- a label listed at more than one price is more than one product, and each
-- gets its usual price appended so the names are unique:
${renamedList}
-- The original labels still import through the app: see
-- seed-product-aliases-${TAG}.sql.
--
-- A label the bakery lists on two pages as two deliveries is split by page
-- (same label, same price; page-scoped aliases route the sheet's rows):
${splitList}
--
-- Same label at the same price is otherwise one product listed twice:
${mergedList}
--
-- price = the price on ${inRange[inRange.length - 1].date}, the last sheet read.
-- date  = ${firstDay}, the first day with counts, so the missing-entries
--         report does not flag days before the bakery started on the app.
-- ---------------------------------------------------------------------------

BEGIN;

TRUNCATE TABLE "Product" RESTART IDENTITY CASCADE;

INSERT INTO "Product" (id, name, type, "sortOrder", price, "isActive", date, "createdAt") VALUES
${products.map((p, i) => `  (${String(p.id).padStart(3)}, ${pad(q(p.name) + ',', nameW)} ${pad(q(p.type) + ',', 16)} ${String(p.id).padStart(3)}, ${money(p.price).padStart(8)}, true, DATE ${q(firstDay)}, NOW())${i === products.length - 1 ? ';' : ','}`).join('\n')}

SELECT setval(pg_get_serial_sequence('"Product"', 'id'), COALESCE(MAX(id), 1)) FROM "Product";

COMMIT;

-- Verify:
--   SELECT COUNT(*) FROM "Product";                                        -- ${products.length}
--   SELECT name FROM "Product" GROUP BY name HAVING COUNT(*) > 1;          -- no rows
`;

const historyRows = products.flatMap((p) => p.history.map((h) => ({ p, ...h })));
const changed = products.filter((p) => p.history.length > 1);
const historySql = `-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Product Price History Seed
-- Source: ${src}. GENERATED — do not edit by hand. Regenerate with:
--   ${regenerate}
--
-- Owns: ProductPriceHistory. Run AFTER seed-products-${TAG}.sql.
--
-- Every product gets its price as of ${inRange[0].date} (the first sheet), then
-- one row for each day its price differs from the day before. Sales on past
-- days are valued at the price in force that day (getEffectivePrice), so these
-- rows are what make the revenue figures match the paper sheet.
--
-- Products whose price moved in this workbook (${changed.length}):
${changed.map((p) => `--   ${pad(p.name, 26)} ${p.history.map((h) => `${h.effectiveAt.slice(5)} ${h.price}`).join(' -> ')}`).join('\n')}
--
-- Single-day spikes (e.g. a pack sold at a bulk price for one special order)
-- are recorded as written on the sheet, followed by the return to normal.
-- ---------------------------------------------------------------------------

BEGIN;

TRUNCATE TABLE "ProductPriceHistory" RESTART IDENTITY;

INSERT INTO "ProductPriceHistory" ("productId", price, "effectiveAt", "createdAt")
SELECT p.id, v.price, v.effective_at::date, NOW()
FROM (VALUES
${historyRows.map((r, i) => `  (${pad(q(r.p.name) + ',', nameW)} ${money(r.price).padStart(8)}, ${q(r.effectiveAt)})${i === historyRows.length - 1 ? '' : ','}`).join('\n')}
) AS v(name, price, effective_at)
JOIN "Product" p ON p.name = v.name AND p."deletedAt" IS NULL;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "ProductPriceHistory";
  IF n <> ${historyRows.length} THEN
    RAISE EXCEPTION 'expected ${historyRows.length} price rows, wrote % — run seed-products-${TAG}.sql first', n;
  END IF;
END $$;

COMMIT;
`;

const aliasSql = `-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Product Alias Seed
-- Source: ${src}. GENERATED — do not edit by hand. Regenerate with:
--   ${regenerate}
--
-- Owns: ProductAlias. Run AFTER seed-products-${TAG}.sql.
--
-- The catalog renames same-labelled products by appending their price
-- (seed-products-${TAG}.sql). The bakery's sheets still say the bare label, so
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
${aliases.map((a, i) => `  (${pad(q(a.product.name) + ',', nameW)} ${pad(q(a.label) + ',', 18)} ${pad(a.section === 'bote' ? "'bote'," : 'NULL::text,', 11)} ${a.priceHint === null ? '    NULL::numeric' : money(a.priceHint).padStart(16)}, ${a.page === null ? 'NULL::int' : String(a.page).padStart(9)}, ${q(`generated from ${src}`)})${i === aliases.length - 1 ? '' : ','}`).join('\n')}
) AS v(name, label, section, price_hint, page, notes)
JOIN "Product" p ON p.name = v.name AND p."deletedAt" IS NULL;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "ProductAlias";
  IF n <> ${aliases.length} THEN
    RAISE EXCEPTION 'expected ${aliases.length} aliases, wrote % — run seed-products-${TAG}.sql first', n;
  END IF;
END $$;

COMMIT;
`;

const nz = inventory.filter((r) => r.delivery || r.leftover || r.reject || r.quantity).length;
const inventorySql = `-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Inventory Seed (branch ${BRANCH}, ${firstDay} .. ${lastDay})
-- Source: ${src}. GENERATED — do not edit by hand. Regenerate with:
--   ${regenerate}
--
-- Owns: Inventory rows for branch "${BRANCH}" on these dates. Run AFTER
-- seed-products-${TAG}.sql. Products are matched by name and the branch by
-- name, so ids do not matter; the script aborts if any is missing.
--
-- Written exactly as the in-app import writes a sheet:
--   quantity  = "Yesterday LO" (opening; equals the previous day's leftover on
--               every row — checked when this file was generated)
--   delivery, leftover, reject from the sheet
--   isAutoGenerated = false, leftoverCountedAt set: the leftover is a count
-- Sold is derived by the app (opening + delivery − leftover − reject).
--
-- Days: ${dataSheets.map((s) => s.date.slice(5)).join(', ')}
--   ${dataSheets.length} days × ${products.length} products = ${inventory.length} rows (${nz} with a non-zero figure).
${openingDay ? `--
-- ${openingDay.date} (${openingDay.name}) is NOT seeded: it is the opening count.
-- Its "Yesterday LO" column is blank (the workbook keeps the opening stock only
-- as one peso total on Day 0), so its per-product sales cannot be derived and
-- would read negative. Its leftover counts are carried in as ${firstDay}'s
-- opening (quantity), which is exactly what that sheet's "Yesterday LO" says.
` : ''}
${skippedAfter.length ? `-- Left out: ${skippedAfter.map((s) => `${s.name} (${s.date})`).join(', ')} — after --through ${THROUGH}.\n` : ''}-- Days after ${lastDay} are not in the workbook yet; the app's autofill opens
-- them from ${lastDay}'s leftover when someone first views them.
--
-- Re-runnable: an existing row for the same branch/product/day is overwritten.
-- If this branch already holds LATER days, run
--   npx tsx scripts/repair-stock-chains.ts --apply
-- afterwards so their openings follow ${lastDay}'s close.
-- ---------------------------------------------------------------------------

BEGIN;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "Branch" WHERE name = ${q(BRANCH)} AND "deletedAt" IS NULL;
  IF n <> 1 THEN
    RAISE EXCEPTION 'expected exactly one live branch named ${BRANCH}, found %', n;
  END IF;
END $$;

INSERT INTO "Inventory"
  ("branchId", "productId", date, quantity, delivery, leftover, reject,
   "isAutoGenerated", "leftoverCountedAt", "createdAt", "updatedAt")
SELECT b.id, p.id, v.day::date, v.quantity, v.delivery, v.leftover, v.reject,
       false, NOW(), NOW(), NOW()
FROM (VALUES
${inventory.map((r, i) => `  (${q(r.date)}, ${pad(q(r.product.name) + ',', nameW)} ${String(r.quantity).padStart(5)}, ${String(r.delivery).padStart(5)}, ${String(r.leftover).padStart(5)}, ${String(r.reject).padStart(4)})${i === inventory.length - 1 ? '' : ','}`).join('\n')}
) AS v(day, name, quantity, delivery, leftover, reject)
JOIN "Product" p ON p.name = v.name AND p."deletedAt" IS NULL
CROSS JOIN (SELECT id FROM "Branch" WHERE name = ${q(BRANCH)} AND "deletedAt" IS NULL) b
ON CONFLICT ("branchId", "productId", date) DO UPDATE SET
  quantity            = EXCLUDED.quantity,
  delivery            = EXCLUDED.delivery,
  leftover            = EXCLUDED.leftover,
  reject              = EXCLUDED.reject,
  "isAutoGenerated"   = false,
  "leftoverCountedAt" = EXCLUDED."leftoverCountedAt",
  "deletedAt"         = NULL,
  "updatedAt"         = NOW();

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n
  FROM "Inventory" i JOIN "Branch" b ON b.id = i."branchId"
  WHERE b.name = ${q(BRANCH)} AND i."deletedAt" IS NULL
    AND i.date BETWEEN DATE ${q(firstDay)} AND DATE ${q(lastDay)};
  IF n <> ${inventory.length} THEN
    RAISE EXCEPTION 'expected ${inventory.length} inventory rows for ${BRANCH} ${firstDay}..${lastDay}, found % — is the catalog from seed-products-${TAG}.sql?', n;
  END IF;
END $$;

COMMIT;
`;

// Counted cash per seeded day. Only the count: expenses, vale, pull-ins and
// pull-outs are not loaded (decision 2026-11-10), so the app's over/short is
// counted cash − its own sales and differs from the sheet's "SHORT / OVER"
// by (PULLIN − PULLOUT − "Less: Out") on each day.
const cashDays = dataSheets.filter((s) => s.actualCash !== null && s.actualCash !== 0);
const cashSql = `-- ---------------------------------------------------------------------------
-- LOUELLA BAKERY — Branch Cash Seed (counted cash, branch ${BRANCH})
-- Source: ${src}. GENERATED — do not edit by hand. Regenerate with:
--   ${regenerate}
--
-- Owns: BranchCashDay.actualCash for branch "${BRANCH}" on the seeded days.
-- Run AFTER seed-inventory-${TAG}.sql.
--
-- actualCash = the sheet's "ACTUAL SALES" (the cash counted in the drawer).
-- Days stay OPEN: an admin reviews and verifies them in /branch-cash. A day
-- that is already VERIFIED is left untouched (it is locked).
--
-- Only the count is loaded. The sheet's own "Expected Sales" also adds PULLIN
-- and subtracts PULLOUT and "Less: Out"; those are peso totals with no product
-- breakdown and are NOT in the app, so the app's over/short (counted cash −
-- sales − expenses − vale) differs from the sheet's "SHORT / OVER" by exactly
-- that amount each day.
--
-- Days: ${cashDays.map((s) => `${s.date.slice(5)} ₱${s.actualCash}`).join(', ')}
-- ---------------------------------------------------------------------------

BEGIN;

DO $$
DECLARE n int;
BEGIN
  SELECT COUNT(*) INTO n FROM "Branch" WHERE name = ${q(BRANCH)} AND "deletedAt" IS NULL;
  IF n <> 1 THEN
    RAISE EXCEPTION 'expected exactly one live branch named ${BRANCH}, found %', n;
  END IF;
END $$;

INSERT INTO "BranchCashDay" ("branchId", date, "actualCash", note, status, "createdAt", "updatedAt")
SELECT b.id, v.day::date, v.actual_cash, ${q(`Counted cash from ${src}`)}, 'OPEN', NOW(), NOW()
FROM (VALUES
${cashDays.map((s, i) => `  (${q(s.date)}, ${money(s.actualCash).padStart(10)})${i === cashDays.length - 1 ? '' : ','}`).join('\n')}
) AS v(day, actual_cash)
CROSS JOIN (SELECT id FROM "Branch" WHERE name = ${q(BRANCH)} AND "deletedAt" IS NULL) b
ON CONFLICT ("branchId", date) DO UPDATE SET
  "actualCash" = EXCLUDED."actualCash",
  note         = EXCLUDED.note,
  "updatedAt"  = NOW()
WHERE "BranchCashDay".status = 'OPEN';

COMMIT;
`;

const files = {
  [`seed-products-${TAG}.sql`]: productsSql,
  [`seed-product-price-history-${TAG}.sql`]: historySql,
  [`seed-product-aliases-${TAG}.sql`]: aliasSql,
  [`seed-inventory-${TAG}.sql`]: inventorySql,
  [`seed-branch-cash-${TAG}.sql`]: cashSql,
};
for (const [name, body] of Object.entries(files)) writeFileSync(join(OUT, name), body);

console.log(`branch ${BRANCH}; sheets read ${inRange.length} (${inRange[0].date}..${inRange[inRange.length - 1].date}); data days ${dataSheets.length} (${firstDay}..${lastDay})`);
console.log(`products ${products.length}; renamed ${renamed.length}; split by page ${products.filter((p) => p.page !== undefined).length}; merged ${products.filter((p) => p.positions.length > 1).length}`);
console.log(`price history ${historyRows.length}; aliases ${aliases.length}; inventory rows ${inventory.length}`);
if (openingDay) console.log(`opening count (not seeded, carried into ${firstDay}): ${openingDay.name} ${openingDay.date}`);
if (skippedAfter.length) console.log(`ignored after --through: ${skippedAfter.map((s) => s.date).join(', ')}`);
for (const name of Object.keys(files)) console.log(`wrote ${join(OUT, name)}`);

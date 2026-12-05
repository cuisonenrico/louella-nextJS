import { PrismaClient } from '@prisma/client';
import * as XLSX from 'xlsx';
import { test, expect } from '../fixtures/test';
import type { Api } from '../fixtures/api';
import { addDays, today } from '../fixtures/dates';
import { buildWorld, managerPage } from '../fixtures/world';
import { assertSafeDatabase, loadE2eEnv } from '../support/env';

type Row = { productId: number; quantity: number; delivery: number; leftover: number; reject: number; leftoverCountedAt: string | null };

/** One day sheet laid out like the bakery's: PAGE 1 heading, page breaks as "PAGE n" rows. */
function workbook(date: string, rows: Array<[label: string, price: number, delivery: number, leftover: number, reject: number]>): Buffer {
  const [y, m, d] = date.split('-').map(Number);
  const header = `${m}/${d}/${String(y).slice(2)}`;
  const aoa: unknown[][] = [
    ['PAGE 1', null, null, null, null, 'DATE:', header],
    ['PRODUCTS', 'PRICES', 'DELIVERY', 'TOTAL', 'LEFTOVER', 'TOTAL', 'REJECT'],
    ...rows.map(([label, price, del, lo, rej]) =>
      /^PAGE \d$/.test(label) ? [label, '', '', '', '', '', ''] : [label, String(price), del, '0', lo, '0', rej],
    ),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Day (1)');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/** ProductAlias has no API (aliases are seeded); write them to the e2e database only. */
async function addPageAliases(label: string, byPage: Record<number, number>) {
  const env = loadE2eEnv();
  assertSafeDatabase(env);
  const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    for (const [page, productId] of Object.entries(byPage)) {
      await db.productAlias.create({ data: { sheetLabel: label.toLowerCase(), page: Number(page), productId } });
    }
  } finally {
    await db.$disconnect();
  }
}

/**
 * "Estante" must be that exact sheet label, so it cannot carry the world's tag. Reuse it if a
 * previous run left it, and retire it at the end so other worlds don't pick it up on Initialize.
 */
async function estante(api: Api): Promise<{ id: number; name: string }> {
  const all = await api.get<Array<{ id: number; name: string }>>('/products', { includeInactive: 'true' });
  const found = all.find((p) => p.name === 'Estante');
  if (found) {
    await api.patch(`/products/${found.id}`, { isActive: true, isEquipment: true, type: 'MISCELLANEOUS' });
    return found;
  }
  return api.post('/products', {
    name: 'Estante', type: 'MISCELLANEOUS', price: 30000, date: addDays(today(), -30), isActive: true, isEquipment: true,
  });
}

test.describe('inventory import', () => {
  test('one sheet label on two pages fills two products, and equipment rows import their count', async ({ api, page }) => {
    const world = await buildWorld(api, { products: 0 });
    const label = `${world.branch.name} Pandesal`;
    const mk = (name: string) =>
      api.post<{ id: number; name: string }>('/products', {
        name, type: 'BREAD', price: 3, date: addDays(today(), -30), isActive: true,
      });
    const am = await mk(`${label} AM`);
    const pm = await mk(`${label} PM`);
    await addPageAliases(label, { 1: am.id, 2: pm.id });
    const shelf = await estante(api);
    try {
      const day = today();
      const file = workbook(day, [
        [label, 3, 720, 50, 10],
        ['PAGE 2', 0, 0, 0, 0],
        [label, 3, 480, 30, 0],
        ['PAGE 4', 0, 0, 0, 0],
        ['Estante', 30000, 0, 3, 0],
      ]);

      await page.goto('/inventory-import');
      await page.locator('input[type="file"]').setInputFiles({
        name: `${world.branch.name}.xlsx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: file,
      });
      await page.getByLabel('Branch').click();
      await page.getByRole('option', { name: world.branch.name, exact: true }).click();
      await page.getByRole('button', { name: 'Preview', exact: true }).click();
      await expect(page.getByText(`Preview: ${world.branch.name}.xlsx`)).toBeVisible();
      await page.getByRole('button', { name: 'Import', exact: true }).click();
      await expect(page.getByText('Import Complete')).toBeVisible();
      await expect(page.getByText('3 processed')).toBeVisible();

      const rows = await api.get<Row[]>(`/inventory/branch/${world.branch.id}/date`, { date: day });
      const of = (id: number) => rows.find((r) => r.productId === id)!;
      // Page 1 is the AM delivery, page 2 the PM one — not summed into one product.
      expect(of(am.id)).toMatchObject({ delivery: 720, leftover: 50, reject: 10 });
      expect(of(pm.id)).toMatchObject({ delivery: 480, leftover: 30, reject: 0 });
      // Equipment is imported as a count, not skipped.
      expect(of(shelf.id)).toMatchObject({ delivery: 0, leftover: 3 });
      expect(of(shelf.id).leftoverCountedAt).not.toBeNull();
    } finally {
      await api.patch(`/products/${shelf.id}`, { isActive: false });
    }
  });

  // The import writes delivery, leftover and reject, so it answers to the same
  // inventory-history:edit-* keys as the sheet: a branch manager may not change delivery.
  test('a branch manager cannot import a delivery that differs from the stored day', async ({ api, browser }) => {
    const world = await buildWorld(api, { products: 1 });
    const p = world.products[0];
    const day = today();
    await api.post('/inventory', { branchId: world.branch.id, productId: p.id, date: day, quantity: 0, delivery: 20, reject: 0 });
    // Managers do not import by default; this one is granted it, and nothing else changes.
    for (const featureKey of ['inventory-import', 'inventory-import:preview', 'inventory-import:import']) {
      await api.put(`/permissions/users/${world.manager.id}`, { featureKey, enabled: true });
    }

    const page = await managerPage(browser, world);
    await page.goto('/inventory-import');
    await page.locator('input[type="file"]').setInputFiles({
      name: `${world.branch.name}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: workbook(day, [[p.name, p.price, 25, 3, 0]]),
    });
    await page.getByLabel('Branch').click();
    await page.getByRole('option', { name: world.branch.name, exact: true }).click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();

    const alert = page.getByTestId('import-field-rights');
    await expect(alert).toContainText('not allowed to edit');
    await expect(alert).toContainText(`${day} · ${p.name} · Delivery`);
    // The day already holds data: overwriting it would change delivery, so that is refused;
    // skipping leaves the day alone, so it stays available.
    await expect(page.getByRole('button', { name: 'Overwrite existing days' })).toBeDisabled();
    await expect(page.getByRole('button', { name: /^Import \(skip/ })).toBeEnabled();

    const rows = await api.get<Row[]>(`/inventory/branch/${world.branch.id}/date`, { date: day });
    expect(rows.find((r) => r.productId === p.id)!.delivery).toBe(20);
    await page.context().close();
  });
});

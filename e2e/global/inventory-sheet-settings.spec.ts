import { test, expect } from '../fixtures/test';
import { today } from '../fixtures/dates';
import { buildWorld, managerPage } from '../fixtures/world';
import { InventorySheet } from '../pages/inventory-sheet.page';
import { Api } from '../fixtures/api';

/**
 * Settings → Inventory Sheet hides columns for EVERYONE, so this spec changes shared state. It runs
 * in the `global-settings` project, after the parallel projects have finished (playwright.config.ts),
 * and always puts every column back.
 */
test.describe('inventory sheet column settings', () => {
  test.describe.configure({ mode: 'serial' });
  test.afterEach(async ({ api }) => {
    await api.put('/inventory-sheet-settings', { hiddenColumns: [] });
  });

  test('an admin hides a column and a branch manager no longer sees it', async ({ api, page, browser }) => {
    const world = await buildWorld(api, { products: 1 });
    const p = world.products[0];

    await page.goto('/settings/inventory-sheet');
    const totalStock = page.getByRole('switch', { name: 'Total Stock', exact: true });
    await expect(totalStock).toBeChecked();
    // The adjustments column carries the paper sheet's name.
    await expect(page.getByRole('switch', { name: 'Pull In / Out', exact: true })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Adjustments', exact: true })).toHaveCount(0);
    // The counts people type are always shown, so they have no switch.
    for (const name of ['Delivery', 'Leftover', 'Reject']) {
      await expect(page.getByRole('switch', { name, exact: true })).toHaveCount(0);
    }
    await totalStock.click();
    const saved = page.waitForResponse((r) => r.url().includes('/api/v1/inventory-sheet-settings') && r.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Save columns' }).click();
    expect((await saved).ok()).toBe(true);
    await expect(api.get<{ hiddenColumns: string[] }>('/inventory-sheet-settings')).resolves.toMatchObject({
      hiddenColumns: ['totalStock'],
    });

    const manager = await managerPage(browser, world);
    const sheet = new InventorySheet(manager);
    await sheet.open(world.branch.name, today(), [p.name]);
    const headers = await sheet.columnHeaders();
    expect(headers).not.toContain('Total Stock');
    expect(headers).toContain('Pull In / Out');
    expect(headers).not.toContain('Adjustments');
    expect(headers).toEqual(expect.arrayContaining(['Product', 'Delivery', 'Leftover', 'Reject', 'Stock ₱', 'Sold']));
    await manager.context().close();
  });

  test('a branch manager cannot change the column setting', async ({ api, request }) => {
    const world = await buildWorld(api, { products: 0 });
    const manager = await Api.login(request, { email: world.manager.email, password: world.manager.password });
    expect((await manager.raw('PUT', '/inventory-sheet-settings', { hiddenColumns: ['sold'] })).status()).toBe(403);
    // Reading it is open to everyone: every sheet needs it.
    expect((await manager.raw('GET', '/inventory-sheet-settings')).status()).toBe(200);
  });
});

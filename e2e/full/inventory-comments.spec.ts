import { devices } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { Api } from '../fixtures/api';
import { today } from '../fixtures/dates';
import { buildWorld, managerPage } from '../fixtures/world';
import { InventorySheet } from '../pages/inventory-sheet.page';
import { PhoneCount } from '../pages/phone-count.page';
import { BranchCashReview } from '../pages/branch-cash-review.page';

type Thread = { comments: { body: string }[]; open: boolean };

/**
 * Managers may not change delivery, so they flag it: a comment on the product's row, from the phone.
 * The admin sees it on the sheet and on the branch-cash review (a warning, never a block), resolves
 * it, and a new comment reopens it.
 */
test.describe('inventory row comments', () => {
  test('a manager flags a row from the phone, the admin is warned, verifies anyway and resolves it', async ({ api, browser, page }) => {
    const world = await buildWorld(api, { products: 1 });
    const p = world.products[0];
    const row = await api.post<{ id: number }>('/inventory', {
      branchId: world.branch.id, productId: p.id, date: today(), quantity: 0, delivery: 24, leftover: 4, reject: 0,
    });

    // The manager, on their phone.
    const phone = await managerPage(browser, world, devices['Pixel 7']);
    const count = new PhoneCount(phone);
    await count.open();
    const sheet = await count.openProduct(p.name);
    await sheet.getByRole('button', { name: 'Comments (0)' }).click();
    await sheet.getByRole('textbox', { name: 'New comment' }).fill('Only 20 arrived, not 24');
    const posted = phone.waitForResponse((r) => r.url().includes(`/inventory/${row.id}/comments`) && r.request().method() === 'POST');
    await sheet.getByRole('button', { name: 'Post comment' }).click();
    expect((await posted).ok()).toBe(true);
    await expect(sheet.getByText('Only 20 arrived, not 24')).toBeVisible();
    await phone.context().close();

    // The admin's branch-cash review warns, and the day can still be verified.
    const review = await new BranchCashReview(page).open(world.branch);
    await expect(page.getByText(/1 product has open comments/)).toBeVisible();
    await review.setCountedCash(0);
    await review.verify();

    // The admin's sheet marks the row (opened after verifying: opening it initializes the
    // rest of the catalog as uncounted rows, which would block verify). They read and resolve.
    const desk = new InventorySheet(page);
    await desk.open(world.branch.name, today(), [p.name]);
    await expect(desk.commentsButton(p.name)).toHaveAccessibleName('Comments (1), open');
    await desk.commentsButton(p.name).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Only 20 arrived, not 24')).toBeVisible();
    await dialog.getByRole('button', { name: 'Mark resolved' }).click();
    await expect(dialog.getByText(/Resolved by/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await api.get<Thread>(`/inventory/${row.id}/comments`)).open).toBe(false);

    // A new comment from the branch reopens it.
    const manager = await Api.login(page.request, { email: world.manager.email, password: world.manager.password });
    await manager.post(`/inventory/${row.id}/comments`, { body: 'Also 2 were crushed' });
    expect((await api.get<Thread>(`/inventory/${row.id}/comments`)).open).toBe(true);
  });

  test('a manager cannot read or write another branch’s comments, nor resolve their own', async ({ api, request }) => {
    const mine = await buildWorld(api, { products: 1 });
    const other = await buildWorld(api, { products: 1 });
    const theirs = await api.post<{ id: number }>('/inventory', {
      branchId: other.branch.id, productId: other.products[0].id, date: today(), quantity: 0, delivery: 5, reject: 0,
    });
    const own = await api.post<{ id: number }>('/inventory', {
      branchId: mine.branch.id, productId: mine.products[0].id, date: today(), quantity: 0, delivery: 5, reject: 0,
    });
    const manager = await Api.login(request, { email: mine.manager.email, password: mine.manager.password });

    expect((await manager.raw('GET', `/inventory/${theirs.id}/comments`)).status()).toBe(404);
    expect((await manager.raw('POST', `/inventory/${theirs.id}/comments`, { body: 'x' })).status()).toBe(404);
    expect((await manager.raw('POST', `/inventory/${own.id}/comments`, { body: 'Short by 2' })).status()).toBe(201);
    expect((await manager.raw('POST', `/inventory/${own.id}/comments/resolve`)).status()).toBe(403);
  });
});

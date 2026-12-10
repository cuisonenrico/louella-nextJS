import { expect, type Locator, type Page } from '@playwright/test';

/**
 * /inventory/details — the daily sheet (src/app/(app)/inventory/details/page.tsx).
 *
 * What the code does, so the locators below make sense:
 *  - Branch is a radio group (ToggleGroup) starting on "All"; the date is a native
 *    <input type="date">. Clicking the branch that is already selected DESELECTS it.
 *  - Rows for a branch/day are created by the explicit "Initialize N rows" button
 *    (POST /inventory/bulk) — viewing does not write.
 *  - Only Delivery, Leftover and Reject are editable. Edits are STAGED, then saved
 *    with "Save Changes" (one PATCH /inventory/bulk).
 *  - Cells have no accessible names, so they are found by column position. Admins can hide
 *    columns for everyone (Settings → Inventory Sheet), so open() reads the live header and
 *    checks it is COLUMNS in order with some left out; it fails loudly on any other change.
 *  - Delivery, Leftover and Reject are inputs only for users holding inventory-history:edit-*
 *    (branch managers: Leftover and Reject). Otherwise the cell shows the number as text.
 *  - A leftover nobody has entered has title "Not counted yet — …" and sells nothing.
 *
 * Most specs drive it as ADMIN (the rules are role-independent). A scoped MANAGER loading and saving it
 * has its own regression test — it once failed with 400 "property branchId should not exist".
 */
export type SheetField = 'delivery' | 'leftover' | 'reject';

const COLUMNS = [
  'Product',
  'Prev. Leftover',
  'Delivery',
  'Delivery ₱',
  'Pull In / Out',
  'Total Stock',
  'Stock ₱',
  'Leftover',
  'Leftover ₱',
  'Reject',
  'Reject ₱',
  'Sold',
  'Revenue',
] as const;
export type SheetColumn = (typeof COLUMNS)[number];

const INPUT_COLUMNS: SheetColumn[] = ['Delivery', 'Leftover', 'Reject'];
const FIELD_COLUMN: Record<SheetField, SheetColumn> = { delivery: 'Delivery', leftover: 'Leftover', reject: 'Reject' };

/** Never hidden by the column setting, so open() can always rely on them. */
const ALWAYS_SHOWN: SheetColumn[] = ['Product', 'Delivery', 'Leftover', 'Reject'];

export class InventorySheet {
  /** The header as last read by open(): the columns actually on screen, in order. */
  private headers: string[] = [...COLUMNS];

  constructor(private readonly page: Page) {}

  /**
   * Select the branch and day, create missing rows, and wait until every named product has a row.
   *
   * Always loads the page fresh. The sheet keeps the PREVIOUS query's rows on screen while a new
   * one loads (keepPreviousData) and caches for 30 s — with "All" selected it even shows one
   * placeholder row per branch — so reading it mid-transition gives stale or duplicated rows.
   * A fresh page has an empty cache, and we wait for the exact response before deciding anything.
   */
  async open(branchName: string, date: string, productNames: string[]) {
    await this.page.goto('/inventory/details');

    const dateInput = this.page.locator('input[type="date"]').first();
    await expect(dateInput).toBeVisible();

    // Register before acting: the request for the FINAL branch+day is the one we wait for.
    const loaded = this.page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        /\/api\/v1\/inventory\/branch\/\d+\/date\?/.test(r.url()) &&
        r.url().includes(`date=${date}`),
    );
    await this.page.getByRole('radio', { name: branchName, exact: true }).click();
    if ((await dateInput.inputValue()) !== date) await dateInput.fill(date);
    expect((await loaded).ok()).toBe(true);

    // Either the rows are there or the Initialize bar is. Not just the branch-only "Pull In / Out"
    // column: while the branch loads, the sheet still shows the "All" rows it had (keepPreviousData)
    // under the branch's header, so a header alone can be the old rows. This world's own product
    // is never among them unless the branch already has its rows.
    const initialize = this.page.getByRole('button', { name: /^Initialize \d+ rows?$/ });
    const adjustments = this.page.getByRole('columnheader', { name: 'Pull In / Out', exact: true });
    const ready = productNames.length > 0 ? this.row(productNames[0]) : adjustments;
    await expect(initialize.or(ready).first()).toBeVisible();

    if (await initialize.isVisible()) {
      const created = this.page.waitForResponse(
        (r) => r.url().includes('/api/v1/inventory/bulk') && r.request().method() === 'POST',
      );
      await initialize.click();
      expect((await created).ok()).toBe(true);
    }

    await expect(adjustments).toBeVisible();
    for (const name of productNames) await expect(this.row(name)).toBeVisible();
    await this.assertLayout();
  }

  row(productName: string): Locator {
    // The Product cell also holds the comment button, so match the name's own text, not the cell's name.
    return this.page.getByRole('row').filter({ has: this.page.getByText(productName, { exact: true }) });
  }

  cell(productName: string, column: SheetColumn): Locator {
    const index = this.headers.indexOf(column);
    if (index < 0) throw new Error(`column "${column}" is not on the sheet (hidden in Settings → Inventory Sheet?)`);
    return this.row(productName).getByRole('cell').nth(index);
  }

  /** Stage values in the row's inputs (not saved until save()). */
  async fill(productName: string, values: Partial<Record<SheetField, number>>) {
    for (const [field, value] of Object.entries(values) as Array<[SheetField, number]>) {
      await this.cell(productName, FIELD_COLUMN[field]).locator('input').fill(String(value));
    }
  }

  async save() {
    const saved = this.page.waitForResponse(
      (r) => r.url().includes('/api/v1/inventory/bulk') && r.request().method() === 'PATCH',
    );
    await this.page.getByRole('button', { name: 'Save Changes' }).click();
    expect((await saved).ok()).toBe(true);
    await expect(this.page.getByText(/unsaved change/)).toHaveCount(0);
  }

  async enter(productName: string, values: Partial<Record<SheetField, number>>) {
    await this.fill(productName, values);
    await this.save();
  }

  /** Assert a cell's number: inputs by value, everything else (and a count this user may not type) by text. */
  async expectNumber(productName: string, column: SheetColumn, expected: number) {
    const cell = this.cell(productName, column);
    if (INPUT_COLUMNS.includes(column) && (await cell.locator('input').count()) > 0)
      await expect(cell.locator('input')).toHaveValue(String(expected));
    else await expect(cell).toHaveText(String(expected));
  }

  /** The row's comment button ("Comments (n)" or "Comments (n), open"). */
  commentsButton(productName: string): Locator {
    return this.row(productName).getByRole('button', { name: /^Comments \(\d+\)/ });
  }

  /** The column headers on screen, in order. */
  async columnHeaders(): Promise<string[]> {
    return (await this.page.locator('thead').first().getByRole('columnheader').allInnerTexts()).map((h) => h.trim());
  }

  /** The leftover cell carries a "Not counted yet" title until a leftover is entered. */
  uncountedMarker(productName: string): Locator {
    return this.cell(productName, 'Leftover');
  }

  /** Open the row's adjustments dialog (the gear button has no accessible name — it is the only button in the cell). */
  async openAdjustments(productName: string): Promise<Locator> {
    await this.cell(productName, 'Pull In / Out').getByRole('button').click();
    const dialog = this.page.getByRole('dialog');
    await expect(dialog.getByText(`Adjustments — ${productName}`)).toBeVisible();
    return dialog;
  }

  /**
   * Try to send `value` units to another branch (a PULL_OUT with a destination) and wait for the
   * server's answer, whatever it is. The dialog stays open; a refusal is shown inside it.
   * Returns the dialog and the response so a test can assert either outcome.
   */
  async attemptTransfer(productName: string, toBranchName: string, value: number) {
    const dialog = await this.openAdjustments(productName);
    await dialog.getByLabel('Type', { exact: true }).click();
    await this.page.getByRole('option', { name: /^Pull Out/ }).click();
    await dialog.getByLabel('Transfer to Branch (optional)').click();
    await this.page.getByRole('option', { name: toBranchName, exact: true }).click();
    // The dialog now just names the branch (the server finds or opens its row) and says what happens next.
    await expect(dialog.getByText(/counts it only after they accept/)).toBeVisible();
    await dialog.getByLabel('Value', { exact: true }).fill(String(value));
    const answered = this.page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().includes('/api/v1/inventory-adjustments/transfer'),
    );
    await dialog.getByRole('button', { name: 'Transfer', exact: true }).click();
    return { dialog, response: await answered };
  }

  /** Send stock to another branch; the sender's PULL_OUT is booked at once, pending the receiver's answer. */
  async sendTransfer(productName: string, toBranchName: string, value: number) {
    const { response } = await this.attemptTransfer(productName, toBranchName, value);
    expect(response.ok()).toBe(true);
    await this.page.keyboard.press('Escape');
    await expect(this.page.getByRole('dialog')).toHaveCount(0);
  }

  /** Add a PULL_IN (the dialog's default type) through the row's adjustments dialog. */
  async addPullIn(productName: string, value: number) {
    const dialog = await this.openAdjustments(productName);
    await dialog.getByLabel('Value', { exact: true }).fill(String(value));
    const created = this.page.waitForResponse(
      (r) => r.url().includes('/api/v1/inventory-adjustments') && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    expect((await created).ok()).toBe(true);
    await this.page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }

  private async assertLayout() {
    const headers = await this.columnHeaders();
    // Columns may be missing — Revenue without inventory-history:revenue, and anything an admin hid
    // in Settings → Inventory Sheet — but what is there must be COLUMNS in order, with the four
    // typed/identity columns always present.
    const expected = COLUMNS.filter((c) => headers.includes(c));
    expect(headers, 'sheet column order changed — update COLUMNS in inventory-sheet.page.ts').toEqual(expected);
    for (const c of ALWAYS_SHOWN) expect(headers).toContain(c);
    this.headers = headers;
  }
}

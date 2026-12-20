import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BILLS_JPEG =
  'C:\\Users\\kavin\\.gemini\\antigravity\\scratch\\paddleocr-model\\data\\real_bills\\medical\\bills.jpeg';
const SCREENSHOTS_DIR = path.resolve(process.cwd(), 'e2e', 'screenshots');
const RUN_ID = Date.now().toString(36);
const USER_A = { name: 'Playwright User A', email: `pw_a_${RUN_ID}@test.local`, pass: 'SecurePass123' };
const USER_B = { name: 'Playwright User B', email: `pw_b_${RUN_ID}@test.local`, pass: 'SecurePass456' };

async function registerViaUi(page: Page, user: { name: string; email: string; pass: string }) {
  await page.goto('/register');
  await page.getByPlaceholder('Kavin Palanisamy').fill(user.name);
  await page.getByPlaceholder('name@company.com').fill(user.email);
  await page.getByPlaceholder('Create a strong password').fill(user.pass);
  await page.getByPlaceholder('Re-enter your password').fill(user.pass);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
}

async function loginViaUi(page: Page, email: string, pass: string) {
  await page.goto('/login');
  await page.getByPlaceholder('name@company.com').fill(email);
  await page.getByPlaceholder('Enter your password').fill(pass);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
}

async function logoutViaUi(page: Page) {
  await page.getByRole('button', { name: 'Workspace profile menu' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
}

test.describe.serial('DocuSense Spend — Playwright Browser E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  });

  test.afterAll(() => {
    // Safely clean up disposable Playwright test users & receipt files (cascades sessions/expenses/attachments)
    const serverDir = path.resolve(process.cwd(), 'server');
    const script = `
      import 'dotenv/config';
      import fs from 'node:fs';
      import path from 'node:path';
      import { PrismaClient } from '@prisma/client';
      const p = new PrismaClient();
      const users = await p.user.findMany({ where: { email: { startsWith: 'pw_' } }, select: { id: true } });
      const userIds = users.map((u) => u.id);
      if (userIds.length > 0) {
        const atts = await p.receiptAttachment.findMany({ where: { expense: { userId: { in: userIds } } } });
        const receiptsDir = path.resolve(process.cwd(), process.env.DOCUMENT_STORAGE_DIR || 'storage/documents', '..', 'expense_receipts');
        for (const a of atts) {
          const fp = path.join(receiptsDir, path.basename(a.storedFileName));
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        }
        await p.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await p.$disconnect();
    `;
    execFileSync('npx', ['tsx', '-e', script], { cwd: serverDir, shell: true, stdio: 'inherit' });
  });

  test('1. Authentication UI, session restoration, duplicate/invalid errors, and logout redirects', async ({ page }) => {
    // Unauthenticated root redirects to /login
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);

    // Register User A & verify session restoration on refresh
    await registerViaUi(page, USER_A);
    await expect(page.getByText('PostgreSQL Server Storage')).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/overview/);
    await expect(page.getByText(USER_A.name)).toBeVisible();

    // Log out & register User B
    await logoutViaUi(page);
    await registerViaUi(page, USER_B);
    await expect(page.getByText(USER_B.name)).toBeVisible();
    await logoutViaUi(page);

    // Duplicate registration shows error
    await page.goto('/register');
    await page.getByPlaceholder('Kavin Palanisamy').fill('Dup User');
    await page.getByPlaceholder('name@company.com').fill(USER_A.email);
    await page.getByPlaceholder('Create a strong password').fill(USER_A.pass);
    await page.getByPlaceholder('Re-enter your password').fill(USER_A.pass);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/already exists/i)).toBeVisible();

    // Invalid login shows error
    await page.goto('/login');
    await page.getByPlaceholder('name@company.com').fill(USER_A.email);
    await page.getByPlaceholder('Enter your password').fill('WrongPass999');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText(/invalid email or password/i)).toBeVisible();

    // Valid login & protected-route redirect after logout
    await loginViaUi(page, USER_A.email, USER_A.pass);
    await logoutViaUi(page);
    await page.goto('/transactions');
    await expect(page).toHaveURL(/\/login/);
  });

  test('2. Real OCR regression workflow (bills.jpeg), PostgreSQL persistence, and two-user isolation', async ({ page }) => {
    await loginViaUi(page, USER_A.email, USER_A.pass);

    // Open Add Expense and upload existing regression fixture bills.jpeg
    await page.getByRole('button', { name: 'Add Expense' }).first().click();
    await expect(page).toHaveURL(/\/add-expense/);

    const fileInput = page.getByTestId('device-upload-input');
    await fileInput.setInputFiles(BILLS_JPEG);

    // Inspect capture preview before submitting to PaddleOCR
    await page.getByRole('button', { name: 'Continue to Analysis' }).click();

    // Wait for real PaddleOCR + category extraction to finish
    await expect(page.getByText('Detected Total')).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText('$220.00')).toBeVisible();
    await expect(page.getByText(/Detected: General Invoice/i)).toBeVisible();

    // Edit amount to 225.00
    await page.getByRole('button', { name: 'Edit amount' }).click();
    await page.getByLabel('Total amount').fill('225.00');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText('$225.00')).toBeVisible();

    // Confirm and save expense
    await page.getByRole('button', { name: 'Confirm & Add Expense' }).click();
    await expect(page.getByText('Expense Saved')).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'expense_saved_desktop.png'), fullPage: true });

    // Verify Overview updates (switch to All Time because bills.jpeg date is 2020-02-01)
    await page.getByRole('button', { name: 'Back to Overview' }).click();
    await expect(page).toHaveURL(/\/overview/);
    await page.getByRole('button', { name: 'Show All Time' }).click();
    await expect(page.getByText('$225.00').first()).toBeVisible();

    // Open Transactions, open details, verify receipt image loads, refresh browser
    await page.getByRole('button', { name: 'Transactions' }).click();
    await expect(page).toHaveURL(/\/transactions/);
    await page.getByRole('button', { name: 'Open' }).first().click();
    const receiptImg = page.locator('img[alt="bills.jpeg"]');
    await expect(receiptImg).toBeVisible();
    const naturalWidth = await receiptImg.evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    // Refresh browser -> expense remains available from PostgreSQL
    await page.reload();
    await expect(page.getByText('Brand Name')).toBeVisible();

    // Capture User A's expense ID
    const listA = await page.evaluate(async () => {
      const r = await fetch('/api/expenses', { credentials: 'include' });
      return r.json();
    });
    expect(listA.expenses.length).toBe(1);
    const expenseAId: string = listA.expenses[0].id;

    // Switch to User B -> verify strict isolation
    await logoutViaUi(page);
    await loginViaUi(page, USER_B.email, USER_B.pass);
    await expect(page.getByText('No expenses recorded yet')).toBeVisible();
    await page.getByRole('button', { name: 'Analytics' }).click();
    await expect(page.getByText('Not enough transaction data for analytics')).toBeVisible();

    // Cross-user API isolation checks from User B's authenticated browser session
    const crossUserStatuses = await page.evaluate(async (id: string) => {
      const csrf = document.cookie
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith('ds_csrf='))
        ?.split('=')[1] ?? '';
      const g1 = (await fetch(`/api/expenses/${id}`, { credentials: 'include' })).status;
      const g2 = (await fetch(`/api/expenses/${id}/receipt`, { credentials: 'include' })).status;
      const p1 = (
        await fetch(`/api/expenses/${id}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(csrf) },
          body: JSON.stringify({ merchant: 'Tampered' }),
        })
      ).status;
      const d1 = (
        await fetch(`/api/expenses/${id}`, {
          method: 'DELETE',
          credentials: 'include',
          headers: { 'X-CSRF-Token': decodeURIComponent(csrf) },
        })
      ).status;
      return { g1, g2, p1, d1 };
    }, expenseAId);
    expect(crossUserStatuses).toEqual({ g1: 404, g2: 404, p1: 404, d1: 404 });

    // Log back in as User A -> verify expense is intact, then delete cleanly
    await logoutViaUi(page);
    await loginViaUi(page, USER_A.email, USER_A.pass);
    await page.getByRole('button', { name: 'Transactions' }).click();
    await expect(page.getByText('Brand Name')).toBeVisible();
  });

  test('3. Responsive layouts (Desktop, Tablet, Mobile) have zero horizontal overflow', async ({ page }) => {
    const viewports = [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'mobile', width: 375, height: 812 },
    ];

    // Check /login responsive
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/login');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Login overflow on ${vp.name}`).toBe(false);
    }

    await loginViaUi(page, USER_A.email, USER_A.pass);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['/overview', '/add-expense', '/transactions', '/analytics', '/profile']) {
        await page.goto(route);
        await page.waitForTimeout(250);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(overflow, `Overflow on ${route} at ${vp.name}`).toBe(false);
      }
      await page.goto('/overview');
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, `overview_${vp.name}.png`), fullPage: true });
    }
  });

  test('4. Failure scenarios (invalid file, OCR failure, receipt 404, expired session, DB offline)', async ({ browser }) => {
    // Block Service Worker in this mock-route test so Playwright page.route intercepts /api/* deterministically
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
    await loginViaUi(page, USER_A.email, USER_A.pass);

    // A. Invalid file extension on Add Expense
    await page.goto('/add-expense');
    await page.getByTestId('device-upload-input').setInputFiles({
      name: 'invalid.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    });
    await expect(page.getByText(/Unsupported file format/i)).toBeVisible();

    // B. OCR failure (intercept /api/analyze)
    await page.route('**/api/analyze', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Simulated OCR failure' }) });
      } else {
        await route.continue();
      }
    });
    await page.getByTestId('device-upload-input').setInputFiles(BILLS_JPEG);
    await page.getByRole('button', { name: 'Continue to Analysis' }).click();
    await expect(page.getByText(/Simulated OCR failure/i)).toBeVisible();
    await page.unroute('**/api/analyze');

    // C. Failed receipt retrieval shows ReceiptPreview error MessageBar
    await page.route('**/api/expenses/*/receipt', async (route) => {
      await route.fulfill({ status: 404, body: 'Not found' });
    });
    await page.goto('/transactions');
    await page.getByRole('button', { name: 'Open' }).first().click();
    await expect(page.getByText(/Failed to load receipt attachment/i)).toBeVisible();
    await page.unroute('**/api/expenses/*/receipt');

    // D. Database unavailable falls back to local IndexedDB indicator
    await page.route('**/api/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, engine: 'paddleocr-local', pythonAvailable: true, databaseConnected: false, azureConfigured: false }),
      });
    });
    await page.goto('/overview');
    await expect(page.getByText('Data stored locally on this device')).toBeVisible();
    await page.unroute('**/api/health');

    // E. Expired session (401 on /api/expenses) redirects gracefully to /login
    await page.route('**/api/expenses*', async (route) => {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Session expired' }) });
    });
    await page.goto('/overview');
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
    await page.unroute('**/api/expenses*');
    } finally {
      await context.close();
    }
  });
});

import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BILLS_JPEG =
  'C:\\Users\\kavin\\.gemini\\antigravity\\scratch\\paddleocr-model\\data\\real_bills\\medical\\bills.jpeg';
const SCREENSHOTS_DIR = path.resolve(process.cwd(), 'e2e', 'screenshots');
const RUN_ID = Date.now().toString(36);
const MOBILE_USER = {
  name: 'Mobile Tester',
  email: `pw_mob_${RUN_ID}@test.local`,
  pass: 'MobilePass123',
};

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 700, isMobile: true },
  { name: 'mobile-375', width: 375, height: 812, isMobile: true },
  { name: 'mobile-390', width: 390, height: 844, isMobile: true },
  { name: 'mobile-430', width: 430, height: 932, isMobile: true },
  { name: 'tablet-768', width: 768, height: 1024, isMobile: true },
  { name: 'desktop-1280', width: 1280, height: 800, isMobile: false },
];

async function registerMobileUser(page: Page) {
  await page.goto('/register');
  await page.getByPlaceholder('Kavin Palanisamy').fill(MOBILE_USER.name);
  await page.getByPlaceholder('name@company.com').fill(MOBILE_USER.email);
  await page.getByPlaceholder('Create a strong password').fill(MOBILE_USER.pass);
  await page.getByPlaceholder('Re-enter your password').fill(MOBILE_USER.pass);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
}

async function loginMobileUser(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('name@company.com').fill(MOBILE_USER.email);
  await page.getByPlaceholder('Enter your password').fill(MOBILE_USER.pass);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
}

function buildMinimalPdfBuffer(): Buffer {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\nxref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n115\n%%EOF\n',
    'utf-8'
  );
}

test.describe.serial('DocuSense Spend — Mobile Camera Capture & Responsive Upload', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  });

  test.afterAll(() => {
    const serverDir = path.resolve(process.cwd(), 'server');
    const script = `
      import 'dotenv/config';
      import fs from 'node:fs';
      import path from 'node:path';
      import { PrismaClient } from '@prisma/client';
      const p = new PrismaClient();
      const users = await p.user.findMany({ where: { email: { startsWith: 'pw_mob_' } }, select: { id: true } });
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

  test('1. Mobile camera input config, validation, cancelled capture, preview, rotate, retake, remove & PDF', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();

    await registerMobileUser(page);

    // Open mobile navigation drawer -> Add Expense
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page
      .getByRole('complementary', { name: 'Primary navigation' })
      .getByRole('button', { name: 'Add Expense' })
      .click();
    await expect(page).toHaveURL(/\/add-expense/);

    // 1. Verify mobile-first upload buttons and touch target size (>= 48px)
    const mobileActions = page.getByTestId('mobile-upload-actions');
    await expect(mobileActions).toBeVisible();
    const takePhotoBtn = mobileActions.getByRole('button', { name: 'Take Photo' });
    const uploadDeviceBtn = mobileActions.getByRole('button', { name: 'Upload from Device' });
    await expect(takePhotoBtn).toBeVisible();
    await expect(uploadDeviceBtn).toBeVisible();

    const takePhotoBox = await takePhotoBtn.boundingBox();
    const uploadBox = await uploadDeviceBtn.boundingBox();
    expect(takePhotoBox?.height).toBeGreaterThanOrEqual(48);
    expect(uploadBox?.height).toBeGreaterThanOrEqual(48);

    // 2. Verify dedicated camera input attributes: accept="image/*" and capture="environment"
    const cameraInput = page.getByTestId('camera-capture-input');
    await expect(cameraInput).toHaveAttribute('accept', 'image/*');
    await expect(cameraInput).toHaveAttribute('capture', 'environment');

    // 3. Verify file validation (empty file, HEIC photo, unsupported format)
    await cameraInput.setInputFiles({
      name: 'empty.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.alloc(0),
    });
    await expect(page.getByText(/empty/i)).toBeVisible();

    const deviceInput = page.getByTestId('device-upload-input');
    await deviceInput.setInputFiles({
      name: 'iphone_photo.heic',
      mimeType: 'image/heic',
      buffer: Buffer.from('fake-heic-bytes'),
    });
    await expect(page.getByText(/HEIC\/HEIF photos are not supported/i)).toBeVisible();

    // 4. Verify cancelled camera capture does not crash or leave broken state
    await cameraInput.evaluate((el: HTMLInputElement) => {
      el.dispatchEvent(new Event('cancel', { bubbles: true }));
    });
    await expect(page.getByText(/Camera capture cancelled/i)).toBeVisible();

    // 5. Simulate camera capture of bills.jpeg -> must show preview (NOT auto-submit)
    await cameraInput.setInputFiles(BILLS_JPEG);
    await expect(page.getByText('Inspect Receipt Before Analysis')).toBeVisible();
    await expect(page.getByText('Capture Quality Checklist')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue to Analysis' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retake Photo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rotate Image' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Image' })).toBeVisible();

    // Verify preview image actually loaded with naturalWidth > 0
    const previewImg = page.locator('img[alt*="Captured receipt preview"]');
    await expect(previewImg).toBeVisible();
    const origDims = await previewImg.evaluate((el: HTMLImageElement) => ({
      w: el.naturalWidth,
      h: el.naturalHeight,
    }));
    expect(origDims.w).toBeGreaterThan(0);

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'mobile_camera_preview.png'), fullPage: true });

    // 6. Rotate Image 90 degrees and verify canvas rotation swapped width/height in the actual blob
    await page.getByRole('button', { name: 'Rotate Image' }).click();
    await expect(page.getByText('Rotated 90°')).toBeVisible();
    const rotDims = await previewImg.evaluate((el: HTMLImageElement) => ({
      w: el.naturalWidth,
      h: el.naturalHeight,
    }));
    expect(rotDims.w).toBe(origDims.h);
    expect(rotDims.h).toBe(origDims.w);

    // 7. Rotate 3 more times back to 0° -> removes rotation badge
    await page.getByRole('button', { name: 'Rotate Image' }).click();
    await expect(page.getByText('Rotated 180°')).toBeVisible();
    await page.getByRole('button', { name: 'Rotate Image' }).click();
    await expect(page.getByText('Rotated 270°')).toBeVisible();
    await page.getByRole('button', { name: 'Rotate Image' }).click();
    await expect(page.getByText('Rotated 270°')).toHaveCount(0);

    // 8. Remove Image returns to clean upload screen
    await page.getByRole('button', { name: 'Remove Image' }).click();
    await expect(mobileActions).toBeVisible();

    // 9. Verify PDF selection still triggers direct OCR submission (and wait for it to finish so engine is free)
    await deviceInput.setInputFiles({
      name: 'sample.pdf',
      mimeType: 'application/pdf',
      buffer: buildMinimalPdfBuffer(),
    });
    await expect(page.getByText('sample.pdf')).toBeVisible();
    await expect(page.getByText(/Extracting receipt details with PaddleOCR/i)).toBeHidden({
      timeout: 30_000,
    });
    await context.close();
  });

  test('2. Full mobile camera capture -> Continue to Analysis -> OCR -> Confirm & Save Expense', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await loginMobileUser(page);

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page
      .getByRole('complementary', { name: 'Primary navigation' })
      .getByRole('button', { name: 'Add Expense' })
      .click();

    await page.getByTestId('camera-capture-input').setInputFiles(BILLS_JPEG);
    await expect(page.getByText('Inspect Receipt Before Analysis')).toBeVisible();

    // Submit captured bill to real PaddleOCR endpoint
    await page.getByRole('button', { name: 'Continue to Analysis' }).click();
    await expect(page.getByText('Detected Total')).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText('$220.00')).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'mobile_expense_review.png'), fullPage: true });

    // Confirm and save expense on mobile
    await page.getByRole('button', { name: 'Confirm & Add Expense' }).click();
    await expect(page.getByText('Expense Saved')).toBeVisible({ timeout: 15_000 });

    await context.close();
  });

  test('3. Responsive layout verification across Mobile, Tablet, and Desktop viewports', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 700 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await loginMobileUser(page);
    await page.goto('/add-expense');

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.getByRole('main').getByText('Add Expense').first()).toBeVisible();

      // Verify no horizontal overflow on documentElement
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      });
      expect(overflow, `Horizontal overflow detected at ${vp.name} (${vp.width}x${vp.height})`).toBe(false);
    }

    await context.close();
  });
});

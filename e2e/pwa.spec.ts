import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOTS_DIR = path.resolve(process.cwd(), 'e2e', 'screenshots');
const RUN_ID = Date.now().toString(36);
const PWA_USER = {
  name: 'PWA Tester',
  email: `pw_pwa_${RUN_ID}@test.local`,
  pass: 'PwaPass123',
};

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 700, isMobile: true },
  { name: 'mobile-375', width: 375, height: 812, isMobile: true },
  { name: 'mobile-390', width: 390, height: 844, isMobile: true },
  { name: 'mobile-430', width: 430, height: 932, isMobile: true },
  { name: 'tablet-768', width: 768, height: 1024, isMobile: true },
  { name: 'desktop-1280', width: 1280, height: 800, isMobile: false },
];

async function registerPwaUser(page: Page) {
  await page.goto('/register');
  await page.getByPlaceholder('Kavin Palanisamy').fill(PWA_USER.name);
  await page.getByPlaceholder('name@company.com').fill(PWA_USER.email);
  await page.getByPlaceholder('Create a strong password').fill(PWA_USER.pass);
  await page.getByPlaceholder('Re-enter your password').fill(PWA_USER.pass);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
}

test.describe.serial('DocuSense Spend — PWA Manifest, Service Worker, Caching & Offline', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  });

  test.afterAll(() => {
    const serverDir = path.resolve(process.cwd(), 'server');
    const script = `
      import 'dotenv/config';
      import { PrismaClient } from '@prisma/client';
      const p = new PrismaClient();
      await p.user.deleteMany({ where: { email: { startsWith: 'pw_pwa_' } } });
      await p.$disconnect();
    `;
    execFileSync('npx', ['tsx', '-e', script], { cwd: serverDir, shell: true, stdio: 'inherit' });
  });

  test('1. Web manifest, metadata, and 192/512/maskable icons are available', async ({ page }) => {
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.name).toBe('DocuSense Spend');
    expect(manifest.short_name).toBe('DocuSense');
    expect(manifest.start_url).toBe('/overview');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#0F6CBD');
    expect(manifest.background_color).toBe('#F5F5F5');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    const has192 = manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any');
    const has512 = manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any');
    const hasMaskable = manifest.icons.some(
      (i) => i.sizes === '512x512' && i.purpose === 'maskable'
    );
    expect(has192).toBe(true);
    expect(has512).toBe(true);
    expect(hasMaskable).toBe(true);

    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(icon.src);
      expect(iconRes.status()).toBe(200);
      expect(iconRes.headers()['content-type']).toContain('image/png');
    }
  });

  test('2. Service Worker registers, caches static shell, never caches /api/*, and handles offline', async ({
    context,
    page,
  }) => {
    await registerPwaUser(page);

    // Wait for Service Worker registration and activation
    const swState = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return {
        active: Boolean(reg.active),
        scope: reg.scope,
      };
    });
    expect(swState.active).toBe(true);

    // Reload once so SW controls the page
    await page.reload();
    await expect(page).toHaveURL(/\/overview/);

    // Trigger authenticated API calls (/api/auth/me and /api/expenses)
    await page.evaluate(async () => {
      await fetch('/api/auth/me', { credentials: 'include' });
      await fetch('/api/expenses', { credentials: 'include' });
    });

    // Verify static shell cache exists AND ZERO /api/* URLs are cached
    const cacheAudit = await page.evaluate(async () => {
      const cacheNames = await caches.keys();
      const cachedUrls: string[] = [];
      for (const name of cacheNames) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        for (const r of reqs) cachedUrls.push(r.url);
      }
      return { cacheNames, cachedUrls };
    });

    expect(cacheAudit.cacheNames.some((n) => n.startsWith('docusense-shell-'))).toBe(true);
    expect(cacheAudit.cachedUrls.some((u) => u.endsWith('/offline.html'))).toBe(true);
    expect(cacheAudit.cachedUrls.some((u) => u.includes('/api/'))).toBe(false);

    // Simulate offline mode
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    await expect(page.getByTestId('offline-fallback-banner')).toBeVisible();
    await expect(page.getByText("You're currently offline.")).toBeVisible();
    await expect(page.getByText(/OCR processing requires backend connectivity/i)).toBeVisible();
    await expect(page.getByText(/Saving expenses requires server connectivity/i)).toBeVisible();

    // Verify /api/expenses fails cleanly with 503 offline JSON (never returns cached financial data)
    const offlineApi = await page.evaluate(async () => {
      const r = await fetch('/api/expenses', { credentials: 'include' });
      const body = await r.json().catch(() => ({}));
      return { status: r.status, body };
    });
    expect(offlineApi.status).toBe(503);
    expect(offlineApi.body.offline).toBe(true);

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'pwa_offline_banner.png'), fullPage: true });

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
  });

  test('3. Install prompt handling, iOS Safari hint, standalone mode detection & responsive viewports', async ({
    browser,
  }) => {
    // A. Simulated Android/Chrome beforeinstallprompt handling
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByPlaceholder('name@company.com').fill(PWA_USER.email);
    await page.getByPlaceholder('Enter your password').fill(PWA_USER.pass);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });

    // Dispatch simulated beforeinstallprompt
    await page.evaluate(() => {
      const ev = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
        prompt?: () => Promise<void>;
        userChoice?: Promise<{ outcome: string; platform: string }>;
      };
      ev.prompt = async () => {};
      ev.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });
      window.dispatchEvent(ev);
    });
    await expect(page.getByTestId('pwa-install-banner')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'pwa_install_banner_mobile.png') });

    // Dismiss install prompt -> persists in localStorage
    await page.getByRole('button', { name: 'Dismiss install prompt' }).click();
    await expect(page.getByTestId('pwa-install-banner')).toHaveCount(0);

    // B. Responsive layout verification across all 6 viewports on Overview, Transactions, Analytics, Add Expense
    const routes = ['/overview', '/add-expense', '/transactions', '/analytics'];
    for (const route of routes) {
      await page.goto(route);
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        );
        expect(overflow, `Overflow at ${route} (${vp.name})`).toBe(false);
      }
    }
    await ctx.close();

    // C. Simulated standalone mode suppresses install banner
    const standaloneCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    await standaloneCtx.addInitScript(() => {
      const origMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query === '(display-mode: standalone)') {
          return {
            matches: true,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
          } as MediaQueryList;
        }
        return origMatchMedia(query);
      };
    });
    const standalonePage = await standaloneCtx.newPage();
    await standalonePage.goto('/login');
    await standalonePage.getByPlaceholder('name@company.com').fill(PWA_USER.email);
    await standalonePage.getByPlaceholder('Enter your password').fill(PWA_USER.pass);
    await standalonePage.getByRole('button', { name: 'Sign in' }).click();
    await expect(standalonePage).toHaveURL(/\/overview/, { timeout: 15_000 });
    await standalonePage.evaluate(() => {
      const ev = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
        prompt?: () => Promise<void>;
        userChoice?: Promise<{ outcome: string; platform: string }>;
      };
      ev.prompt = async () => {};
      ev.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
      window.dispatchEvent(ev);
    });
    await expect(standalonePage.getByTestId('pwa-install-banner')).toHaveCount(0);
    await standaloneCtx.close();

    // D. Simulated iOS Safari UA shows Add to Home Screen instructions
    const iosCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    });
    const iosPage = await iosCtx.newPage();
    await iosPage.goto('/login');
    await iosPage.getByPlaceholder('name@company.com').fill(PWA_USER.email);
    await iosPage.getByPlaceholder('Enter your password').fill(PWA_USER.pass);
    await iosPage.getByRole('button', { name: 'Sign in' }).click();
    await expect(iosPage).toHaveURL(/\/overview/, { timeout: 15_000 });
    await expect(iosPage.getByTestId('pwa-ios-install-hint')).toBeVisible();
    await iosCtx.close();
  });
});

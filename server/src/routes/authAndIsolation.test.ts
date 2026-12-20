import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import 'dotenv/config';
import express from 'express';
import { getPrisma } from '../db/prisma.js';
import { createAuthRateLimiter } from '../middleware/authMiddleware.js';
import authRoutes from './auth.js';
import analyzeRoutes from './analyze.js';
import expensesRoutes from './expenses.js';
import historyRoutes from './history.js';

function extractCookieMap(setCookies: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const sc of setCookies) {
    const first = sc.split(';')[0];
    const idx = first.indexOf('=');
    if (idx > 0) {
      out[first.slice(0, idx).trim()] = decodeURIComponent(first.slice(idx + 1).trim());
    }
  }
  return out;
}

function cookieHeader(jar: Record<string, string>): string {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('; ');
}

test('Authentication, CSRF, Rate Limiting, and Two-User Isolation (15 security scenarios)', async () => {
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api', authRoutes);
  testApp.use('/api', analyzeRoutes);
  testApp.use('/api', expensesRoutes);
  testApp.use('/api', historyRoutes);

  const server = http.createServer(testApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const suffix = crypto.randomUUID().slice(0, 8);
  const emailA = `user_a_${suffix}@test.local`;
  const emailB = `user_b_${suffix}@test.local`;
  const passA = 'SecurePass123';
  const passB = 'AnotherPass456';
  const prisma = getPrisma()!;

  try {
    // 7. Protected endpoints reject unauthenticated requests (401)
    assert.equal((await fetch(`${baseUrl}/api/expenses`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/expenses/summary`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/expenses/analytics`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/history`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/analyze`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/analyze/00000000-0000-0000-0000-000000000000`)).status, 401);

    // 1. Successful registration (User A)
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User A', email: emailA, password: passA }),
    });
    assert.equal(regA.status, 201);
    const regAData = (await regA.json()) as { user: { id: string; email: string; passwordHash?: string }; csrfToken: string };
    assert.equal(regAData.user.email, emailA);
    assert.equal(regAData.user.passwordHash, undefined);
    const rawSetCookiesA = regA.headers.getSetCookie();
    assert.ok(rawSetCookiesA.some((c) => c.includes('ds_session=') && c.includes('HttpOnly')));
    const jarA = extractCookieMap(rawSetCookiesA);

    // 2. Duplicate email registration rejected (409)
    const dupReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User A Dup', email: emailA, password: passA }),
    });
    assert.equal(dupReg.status, 409);

    // Register User B
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'User B', email: emailB, password: passB }),
    });
    assert.equal(regB.status, 201);
    const jarB = extractCookieMap(regB.headers.getSetCookie());

    // 13. Session restoration via /api/auth/me
    const meA = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader(jarA) },
    });
    assert.equal(meA.status, 200);
    assert.equal(((await meA.json()) as { user: { email: string } }).user.email, emailA);

    // 14. CSRF protection blocks state-changing requests without/wrong X-CSRF-Token (403)
    const noCsrf = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader(jarA) },
      body: JSON.stringify({
        merchant: 'NoCSRF',
        expenseDate: '2026-12-18',
        category: 'other',
        amountMinor: 1000,
        currency: 'INR',
      }),
    });
    assert.equal(noCsrf.status, 403);

    // User B creates an expense with a valid JPEG receipt attachment
    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const formB = new FormData();
    formB.append('file', new Blob([jpegBuf], { type: 'image/jpeg' }), 'b_receipt.jpg');
    formB.append(
      'metadata',
      JSON.stringify({
        merchant: 'User B Secret Clinic',
        expenseDate: '2026-12-18',
        category: 'healthcare',
        amountMinor: 50000,
        currency: 'INR',
      })
    );
    const createB = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { Cookie: cookieHeader(jarB), 'X-CSRF-Token': jarB.ds_csrf },
      body: formB,
    });
    assert.equal(createB.status, 201);
    const expBId = ((await createB.json()) as { expense: { id: string } }).expense.id;

    // User A creates their own expense
    const createA = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader(jarA),
        'X-CSRF-Token': jarA.ds_csrf,
      },
      body: JSON.stringify({
        merchant: 'User A Cafe',
        expenseDate: '2026-12-18',
        category: 'food_restaurants',
        amountMinor: 12000,
        currency: 'INR',
      }),
    });
    assert.equal(createA.status, 201);

    // 8. User A cannot list or access User B's expense (404)
    const listA = (await (
      await fetch(`${baseUrl}/api/expenses`, { headers: { Cookie: cookieHeader(jarA) } })
    ).json()) as { expenses: Array<{ id: string }> };
    assert.equal(listA.expenses.length, 1);
    assert.equal(listA.expenses.some((e) => e.id === expBId), false);
    assert.equal(
      (await fetch(`${baseUrl}/api/expenses/${expBId}`, { headers: { Cookie: cookieHeader(jarA) } })).status,
      404
    );

    // 9. User A cannot retrieve User B's receipt (404)
    assert.equal(
      (await fetch(`${baseUrl}/api/expenses/${expBId}/receipt`, { headers: { Cookie: cookieHeader(jarA) } })).status,
      404
    );

    // 10. User A cannot modify User B's expense (404)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/expenses/${expBId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookieHeader(jarA),
            'X-CSRF-Token': jarA.ds_csrf,
          },
          body: JSON.stringify({ merchant: 'Hacked' }),
        })
      ).status,
      404
    );

    // 11. User A cannot delete User B's expense (404)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/expenses/${expBId}`, {
          method: 'DELETE',
          headers: { Cookie: cookieHeader(jarA), 'X-CSRF-Token': jarA.ds_csrf },
        })
      ).status,
      404
    );

    // 12. User-specific analytics & summary isolation
    const sumA = (await (
      await fetch(`${baseUrl}/api/expenses/summary?range=all`, { headers: { Cookie: cookieHeader(jarA) } })
    ).json()) as { totalSpentMinor: number; transactionCount: number };
    assert.equal(sumA.totalSpentMinor, 12000);
    assert.equal(sumA.transactionCount, 1);

    const anaB = (await (
      await fetch(`${baseUrl}/api/expenses/analytics`, { headers: { Cookie: cookieHeader(jarB) } })
    ).json()) as { totalSpentMinor: number; totalTransactions: number };
    assert.equal(anaB.totalSpentMinor, 50000);
    assert.equal(anaB.totalTransactions, 1);

    // User B deletes their own expense (cleaning up receipt file too)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/expenses/${expBId}`, {
          method: 'DELETE',
          headers: { Cookie: cookieHeader(jarB), 'X-CSRF-Token': jarB.ds_csrf },
        })
      ).status,
      200
    );

    // 6. Logout revokes session
    const logoutA = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader(jarA), 'X-CSRF-Token': jarA.ds_csrf },
    });
    assert.equal(logoutA.status, 200);
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookieHeader(jarA) } })).status,
      401
    );

    // 4. Incorrect password rejected (401)
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'WrongPassword1' }),
    });
    assert.equal(badLogin.status, 401);

    // 3. Successful login (two sessions for User A) -> change password revokes other session
    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: passA, rememberMe: true }),
    });
    assert.equal(goodLogin.status, 200);
    const jarA2 = extractCookieMap(goodLogin.headers.getSetCookie());

    const goodLogin2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: passA }),
    });
    assert.equal(goodLogin2.status, 200);
    const jarA3 = extractCookieMap(goodLogin2.headers.getSetCookie());

    const chgPw = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader(jarA2),
        'X-CSRF-Token': jarA2.ds_csrf,
      },
      body: JSON.stringify({ currentPassword: passA, newPassword: 'NewSecurePass789' }),
    });
    assert.equal(chgPw.status, 200);
    // Other session (jarA3) must be revoked
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookieHeader(jarA3) } })).status, 401);
    // Current session (jarA2) remains valid until expired
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookieHeader(jarA2) } })).status, 200);

    // 5. Expired session rejected (401)
    const tokenHashA2 = crypto.createHash('sha256').update(jarA2.ds_session).digest('hex');
    await prisma.authSession.update({
      where: { tokenHash: tokenHashA2 },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookieHeader(jarA2) } })).status,
      401
    );

    // 15. Authentication rate limiting returns 429
    const rlApp = express();
    rlApp.post('/rl', createAuthRateLimiter({ windowMs: 60_000, maxAttempts: 2 }), (_req, res) => {
      res.json({ ok: true });
    });
    const rlServer = http.createServer(rlApp);
    await new Promise<void>((resolve) => rlServer.listen(0, '127.0.0.1', resolve));
    const rlPort = (rlServer.address() as { port: number }).port;
    try {
      assert.equal((await fetch(`http://127.0.0.1:${rlPort}/rl`, { method: 'POST' })).status, 200);
      assert.equal((await fetch(`http://127.0.0.1:${rlPort}/rl`, { method: 'POST' })).status, 200);
      assert.equal((await fetch(`http://127.0.0.1:${rlPort}/rl`, { method: 'POST' })).status, 429);
    } finally {
      rlServer.close();
    }
  } finally {
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
    await prisma.$disconnect();
    server.close();
  }
});

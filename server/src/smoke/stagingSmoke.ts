import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';
import { getPrisma } from '../db/prisma.js';

const BASE = process.env.STAGING_BASE_URL || 'http://localhost:3001';
const BILLS_JPEG =
  process.env.SMOKE_SAMPLE_IMAGE ||
  path.resolve(process.cwd(), '..', '..', 'paddleocr-model', 'data', 'real_bills', 'medical', 'bills.jpeg');

function parseSetCookies(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const sc of headers.getSetCookie()) {
    const first = sc.split(';')[0];
    const idx = first.indexOf('=');
    if (idx > 0) out[first.slice(0, idx).trim()] = decodeURIComponent(first.slice(idx + 1).trim());
  }
  return out;
}

function cookieStr(jar: Record<string, string>): string {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('; ');
}

async function runSmoke() {
  const suffix = crypto.randomUUID().slice(0, 8);
  const emailA = `smoke_a_${suffix}@test.local`;
  const emailB = `smoke_b_${suffix}@test.local`;
  const pass = 'SmokePass123';

  try {
    // 1. Health check
    const healthRes = await fetch(`${BASE}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; pythonAvailable: boolean; databaseConnected: boolean };
    assert.equal(health.ok, true);
    assert.equal(health.pythonAvailable, true);
    assert.equal(health.databaseConnected, true);
    console.log('[smoke] 1/8 Health OK:', JSON.stringify(health));

    // 2. Register User A & User B
    const regA = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Smoke A', email: emailA, password: pass }),
    });
    assert.equal(regA.status, 201);
    const jarA = parseSetCookies(regA.headers);

    const regB = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Smoke B', email: emailB, password: pass }),
    });
    assert.equal(regB.status, 201);
    const jarB = parseSetCookies(regB.headers);
    console.log('[smoke] 2/8 Registration OK');

    // 3. Login User A
    const loginA = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: pass }),
    });
    assert.equal(loginA.status, 200);
    const jarA2 = parseSetCookies(loginA.headers);
    console.log('[smoke] 3/8 Login OK');

    // 4. Authenticated OCR execution (bills.jpeg)
    const imgBuf = fs.readFileSync(BILLS_JPEG);
    const ocrForm = new FormData();
    ocrForm.append('file', new Blob([imgBuf], { type: 'image/jpeg' }), 'bills.jpeg');
    ocrForm.append('modelId', 'prebuilt-invoice');
    const ocrPost = await fetch(`${BASE}/api/analyze`, {
      method: 'POST',
      headers: { Cookie: cookieStr(jarA2), 'X-CSRF-Token': jarA2.ds_csrf },
      body: ocrForm,
    });
    assert.equal(ocrPost.status, 202);
    const { jobId } = (await ocrPost.json()) as { jobId: string };

    let poll: { status: string; result?: Record<string, unknown> } = { status: 'running' };
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const r = await fetch(`${BASE}/api/analyze/${jobId}`, {
        headers: { Cookie: cookieStr(jarA2) },
      });
      assert.equal(r.status, 200);
      poll = (await r.json()) as typeof poll;
      if (poll.status === 'succeeded' || poll.status === 'failed') break;
    }
    assert.equal(poll.status, 'succeeded');
    console.log('[smoke] 4/8 OCR execution OK');

    // 5. Create expense with receipt attachment
    const expForm = new FormData();
    expForm.append('file', new Blob([imgBuf], { type: 'image/jpeg' }), 'bills.jpeg');
    expForm.append(
      'metadata',
      JSON.stringify({
        merchant: 'Smoke Test Invoice',
        expenseDate: '2020-02-01',
        category: 'other',
        amountMinor: 22000,
        currency: 'USD',
        reviewStatus: 'verified',
        needsManualReview: false,
      })
    );
    const createRes = await fetch(`${BASE}/api/expenses`, {
      method: 'POST',
      headers: { Cookie: cookieStr(jarA2), 'X-CSRF-Token': jarA2.ds_csrf },
      body: expForm,
    });
    assert.equal(createRes.status, 201);
    const { expense } = (await createRes.json()) as { expense: { id: string } };
    console.log('[smoke] 5/8 Expense & receipt upload OK:', expense.id);

    // 6. Retrieve expense & receipt as User A
    const getExp = await fetch(`${BASE}/api/expenses/${expense.id}`, {
      headers: { Cookie: cookieStr(jarA2) },
    });
    assert.equal(getExp.status, 200);
    const getRec = await fetch(`${BASE}/api/expenses/${expense.id}/receipt`, {
      headers: { Cookie: cookieStr(jarA2) },
    });
    assert.equal(getRec.status, 200);
    assert.equal((await getRec.arrayBuffer()).byteLength, imgBuf.length);
    console.log('[smoke] 6/8 Expense & receipt retrieval OK');

    // 7. User B isolation check (must get 404)
    assert.equal(
      (await fetch(`${BASE}/api/expenses/${expense.id}`, { headers: { Cookie: cookieStr(jarB) } })).status,
      404
    );
    assert.equal(
      (await fetch(`${BASE}/api/expenses/${expense.id}/receipt`, { headers: { Cookie: cookieStr(jarB) } })).status,
      404
    );
    console.log('[smoke] 7/8 User isolation OK');

    // 8. Delete expense & logout
    assert.equal(
      (
        await fetch(`${BASE}/api/expenses/${expense.id}`, {
          method: 'DELETE',
          headers: { Cookie: cookieStr(jarA2), 'X-CSRF-Token': jarA2.ds_csrf },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${BASE}/api/auth/logout`, {
          method: 'POST',
          headers: { Cookie: cookieStr(jarA2), 'X-CSRF-Token': jarA2.ds_csrf },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${BASE}/api/auth/logout`, {
          method: 'POST',
          headers: { Cookie: cookieStr(jarB), 'X-CSRF-Token': jarB.ds_csrf },
        })
      ).status,
      200
    );
    void jarA;
    console.log('[smoke] 8/8 Cleanup & logout OK — ALL STAGING SMOKE CHECKS PASSED');
  } finally {
    const prisma = getPrisma();
    if (prisma) {
      await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });
      await prisma.$disconnect();
    }
  }
}

runSmoke().catch((err) => {
  console.error('[smoke] FAILED:', err);
  process.exit(1);
});

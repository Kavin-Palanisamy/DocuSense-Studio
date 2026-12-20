# DocuSense Spend — Security Audit Report

**Application Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`

---

## 1. Security Gap Discovered & Fixed During Audit

- **Unprotected OCR & History Endpoints (`server/src/routes/analyze.ts`, `server/src/routes/history.ts`, `server/src/services/paddleOcrService.ts`):**
  - *Finding:* During the audit, `POST /api/analyze`, `GET /api/analyze/:jobId`, and `/api/history/*` lacked `requireAuth`, `requireCsrf`, rate limiting, and per-user ownership checks.
  - *Fix:*
    - Added `requireAuth`, `requireCsrf`, and a 30-requests/15-min rate limiter (`createAuthRateLimiter`) to `POST /api/analyze`.
    - Attached `userId` to `LocalAnalysisJob` and enforced `job.userId === req.authUser!.id` on `GET /api/analyze/:jobId` (returning `404` for cross-user access).
    - Added `router.use('/history', requireAuth)` and `requireCsrf` on `DELETE /api/history/:id`, passing `req.authUser!.id` to `listScanHistory`, `getScanHistoryById`, and `deleteScanHistoryById`.
    - Updated `src/services/analyzeApi.ts` to send `credentials: 'include'`, `X-CSRF-Token`, and dispatch `ds:unauthorized` on `401` so `AuthContext` clears stale sessions immediately.

---

## 2. Security Controls Verification Matrix

| Control | Audited Files | Status |
| :--- | :--- | :--- |
| 1. All user-specific APIs require authentication | `auth.ts`, `expenses.ts`, `analyze.ts`, `history.ts` | **Verified** (`requireAuth` on all `/api/expenses*`, `/api/history*`, `/api/analyze*`, `/api/auth/me`, `/api/auth/logout`, `/api/auth/change-password`; `/api/health` remains public) |
| 2. Cross-user expense & receipt isolation | `expenseDbService.ts`, `expenses.ts` | **Verified** (all queries scope by `req.authUser!.id`; cross-user access returns `404`) |
| 3. OCR upload auth & abuse protection | `analyze.ts`, `paddleOcrService.ts` | **Verified** (`requireAuth`, `requireCsrf`, 30 req/15m rate limit, 20 MB limit, magic-byte validation) |
| 4. Protected receipt file storage | `expenseStorageService.ts`, `expenses.ts` | **Verified** (`server/storage/expense_receipts` not statically served; `resolveSafeReceiptPath` prevents path traversal) |
| 5. Session cookie attributes | `authMiddleware.ts` | **Verified** (`ds_session` is `HttpOnly`, `SameSite=Lax`, `Secure` in `NODE_ENV=production`) |
| 6. CSRF protection | `authMiddleware.ts`, `authApi.ts` | **Verified** (`ds_csrf` + `X-CSRF-Token` `timingSafeEqual` on all mutating authenticated routes) |
| 7. CORS origin restriction | `server/src/index.ts` | **Verified** (restricted to `CORS_ORIGIN` with `credentials: true`) |
| 8. No password hashes or tokens in responses | `authService.ts` | **Verified** (`sanitizeUser` strips `passwordHash`; only SHA-256 `tokenHash` stored in `AuthSession`) |
| 9. Password change invalidates other sessions | `authService.ts` | **Verified** (`changeUserPassword` revokes all other active sessions in `$transaction`) |
| 10. Logout revokes server-side session | `authService.ts`, `auth.ts` | **Verified** (`revokedAt` set on `AuthSession`, cookies cleared) |
| 11. Session expiration enforcement | `authService.ts` | **Verified** (`expiresAt <= new Date()` rejected with `401`) |
| 12. File upload limits & signatures | `expenseStorageService.ts`, `paddleOcrService.ts` | **Verified** (20 MB cap + `detectFileTypeFromSignature` magic-byte check) |
| 13. Ownership enforced in all DB queries | `expenseDbService.ts`, `historyService.ts` | **Verified** |
| 14. Rate limiting on sensitive endpoints | `auth.ts`, `analyze.ts` | **Verified** (sliding-window rate limiter on `/auth/login`, `/auth/register`, `/analyze`) |

---

## 3. Legacy Data & Ownership Recovery Policy

- Inspected `docusense` prior to auth migration: `1` `User` (`default-local-user`), `0` `Expense` records, `1` legacy `Document` record.
- `default-local-user` has `passwordHash = null`, so it cannot be logged into with any hardcoded password, and newly registered users cannot claim its records.
- **Manual Ownership Recovery Policy:** If any legacy records under `default-local-user` need to be claimed by a real account, an administrator must explicitly verify the target `User.id` and run a one-time audited SQL/Prisma update transferring `userId` from `'default-local-user'` to the verified user's UUID.

---

## 4. Remaining Limitations (Not Production-Certified)

1. Automated tests do not constitute a full production security audit or penetration test.
2. Rate limiting is in-memory per Node.js process; horizontal scaling requires Redis or an API gateway.
3. No email-based password reset exists (no SMTP/email provider configured).
4. `Secure` cookie flag requires HTTPS (`NODE_ENV=production`) in deployment.

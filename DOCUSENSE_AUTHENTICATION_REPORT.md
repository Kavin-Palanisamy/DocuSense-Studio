# DocuSense Spend — Authentication & Multi-User Architecture Report

**Application Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Python OCR Engine:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model` (unchanged)

---

## 1. Authentication & Session Security Architecture

- **Password Hashing:** `argon2` (`argon2id`) via `server/src/services/authService.ts`. Plaintext passwords are never stored or returned.
- **Session Tokens:** Opaque 32-byte (`crypto.randomBytes(32).toString('hex')`) server-side tokens. Only the SHA-256 hash (`tokenHash`) is stored in PostgreSQL `AuthSession`.
- **Cookies:**
  - `ds_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `NODE_ENV === 'production'`. Never stored in `localStorage`.
  - `ds_csrf`: `SameSite=Lax`, `Path=/` paired with `X-CSRF-Token` header verification (`crypto.timingSafeEqual`) on cookie-authenticated `POST` / `PATCH` / `DELETE` requests (`requireCsrf`).
- **Session Lifetimes & Revocation:** 24-hour default TTL, 30-day TTL when `rememberMe` is checked; `POST /api/auth/logout` revokes the session (`revokedAt`), and `POST /api/auth/change-password` revokes all other active sessions for the user.
- **Rate Limiting & CORS:** Sliding-window rate limiter (`createAuthRateLimiter`) on `/api/auth/login` and `/api/auth/register` returning `429`; CORS restricted to configured `CORS_ORIGIN` (`http://localhost:5173`, `http://127.0.0.1:5173`) with `credentials: true`.

---

## 2. Database Modifications & Existing Data Migration

- **Schema (`server/prisma/schema.prisma`):**
  - Added `passwordHash String?` and `sessions AuthSession[]` to `User`.
  - Added `AuthSession` (`id`, `userId`, `tokenHash` unique, `rememberMe`, `expiresAt`, `revokedAt`, `createdAt`).
  - Preserved all existing models (`Document`, `ScanJob`, `ExtractedField`, `BillItem`, `FinancialValidation`, `ProcessingHistory`, `Expense`, `ReceiptAttachment`).
- **Migration Applied:** `20261218151750_add_user_auth_and_sessions` (non-destructive).
- **Existing Data Inspection:** Before migration, `docusense` contained `0` `Expense` records, `1` `Document` record, and `1` `User` (`default-local-user`). `default-local-user` was preserved with `passwordHash = null` (cannot be logged into with a hardcoded password, and newly registered users cannot claim its records). Any future legacy records under `default-local-user` require an explicit manual SQL/admin assignment to a verified user ID.

---

## 3. API Endpoints & Expense Ownership Enforcement

### Authentication Endpoints (`server/src/routes/auth.ts`)
- `POST /api/auth/register` — Validates name/email/password, enforces unique email (`409`), hashes with Argon2id, sets `ds_session` + `ds_csrf`.
- `POST /api/auth/login` — Verifies Argon2id hash (`401` on invalid credentials), supports `rememberMe`, sets `ds_session` + `ds_csrf`.
- `POST /api/auth/logout` — Requires `requireAuth` + `requireCsrf`, revokes session in PostgreSQL, clears cookies.
- `GET /api/auth/me` — Requires `requireAuth`, restores session user without exposing `passwordHash` or `tokenHash`.
- `POST /api/auth/change-password` — Requires `requireAuth` + `requireCsrf`, verifies current password, updates Argon2id hash, revokes other sessions.

### Expense Ownership (`server/src/routes/expenses.ts`, `server/src/services/expenseDbService.ts`)
- Removed `DEFAULT_USER_ID` from all expense queries.
- All endpoints (`GET /api/expenses`, `POST /api/expenses`, `POST /api/expenses/import`, `GET /api/expenses/:id`, `PATCH /api/expenses/:id`, `DELETE /api/expenses/:id`, `GET /api/expenses/:id/receipt`, `GET /api/expenses/summary`, `GET /api/expenses/analytics`) require `requireAuth` (and `requireCsrf` on mutations) and scope every Prisma query by `req.authUser!.id`. Cross-user access returns `404 Not Found`.

---

## 4. Frontend Changes

- **`src/services/authApi.ts` & `src/context/AuthContext.tsx`:** Session restoration on startup via `GET /api/auth/me`, CSRF header attachment (`X-CSRF-Token`), login, register, logout, and password change.
- **`src/pages/LoginPage.tsx` & `src/pages/RegisterPage.tsx`:** Fluent UI login (show/hide password, remember session, validation) and registration (live password requirements checklist).
- **`src/pages/ProfilePage.tsx`:** Displays user name, email, member-since date, sign-out button, and change-password form.
- **`src/App.tsx` & `src/context/SpendContext.tsx`:** Protected all expense routes (redirecting unauthenticated users to `/login`), cleared in-memory expenses on logout, and updated `Sidebar.tsx` / `TopBar.tsx` with authenticated user profile menus.

---

## 5. Verification, Security Tests & Builds

| Check | Result |
| :--- | :--- |
| **Security & Two-User Isolation Suite (`server/src/routes/authAndIsolation.test.ts`)** | **Passed** (all 15 scenarios: registration, duplicate `409`, login, wrong password `401`, expired session `401`, logout revocation, protected endpoints `401`, User A blocked from User B's expense/receipt/PATCH/DELETE `404`, isolated summary & analytics, session restoration, CSRF `403`, rate limit `429`) |
| **Backend Unit Tests (`paddleOcrService.test.ts`, `expenseStorageService.test.ts`, `authAndIsolation.test.ts`)** | **Passed** (`3/3`) |
| **Backend TypeScript Build (`tsc`)** | **Passed** (`exit code 0`) |
| **Frontend Unit Tests (`analyzeApi.test.ts`, `spendPlatform.test.ts`)** | **Passed** (`8/8`) |
| **Frontend Production Build (`tsc -b && vite build`)** | **Passed** (`✓ 2183 modules`, `✓ built in 1.75s`) |

---

## 6. Remaining Security Limitations

1. **No Password-Reset Email Flow:** Password reset via email is intentionally omitted because no email provider/SMTP service is configured.
2. **In-Memory Rate Limiter:** `createAuthRateLimiter` stores attempt timestamps in process memory (single-instance local development); multi-instance production deployments would require a shared store such as Redis.
3. **HTTPS Required for `Secure` Cookies:** In local HTTP development (`NODE_ENV !== 'production'`), `Secure` is false so cookies work on `localhost`; production deployments must serve over HTTPS with `NODE_ENV=production`.
4. **Legacy Scan/History Routes:** Legacy `/api/analyze` and `/api/history` routes remain unchanged for backward compatibility and are not yet scoped by `requireAuth`.
5. **Not a Production Security Audit:** Passing automated integration tests verifies the implemented controls in local development, not full production security certification.

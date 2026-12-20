# DocuSense Spend — Staging Deployment Preparation Report

**Application Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Python OCR Engine:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model` (frozen baseline preserved)

---

## 1. Staging Deployment Architecture

Reproducible **single-server** staging stack (`docker-compose.yml`):
- **`caddy` (`caddy:2-alpine`):** HTTPS reverse proxy on `:80` / `:443` using configurable `APP_DOMAIN`, forwarding `X-Forwarded-Proto` / `X-Forwarded-Host` to `docusense:3001`, enforcing `25MB` max request body and HSTS/security headers.
- **`docusense` (single instance, `Dockerfile`):** Node.js 20 + Express production backend + built React Vite bundle + Python 3.11 CPU PaddleOCR (`PP-OCRv6_small` + `PP-StructureV3`). Single-instance constraint enforced because the OCR job queue and rate limiter are in-memory.
- **`postgres` (`postgres:16-alpine`):** Persistent `postgres_data` volume; runtime `DATABASE_URL` uses the non-superuser `docusense_app` role, while `MIGRATION_DATABASE_URL` runs `prisma migrate deploy` as the schema owner.

---

## 2. Files Created or Modified

| File | Purpose |
| :--- | :--- |
| `Dockerfile` | Fixed build-context paths (`doc-intelligence-studio/` + `paddleocr-model/`), created `/app/storage/documents` & `/app/storage/expense_receipts`, separated `MIGRATION_DATABASE_URL` migration execution from `docusense_app` runtime. |
| `docker-compose.yml` | Removed hardcoded credentials; added `caddy` HTTPS service, `app_storage` + `paddle_models` + `postgres_data` persistent volumes, `docusense_app` runtime `DATABASE_URL`, and health checks. |
| `.env.example` | Root Docker Compose staging template (`APP_DOMAIN`, `CORS_ORIGIN`, `POSTGRES_*`, `APP_DB_*`). |
| `deploy/Caddyfile` | Configurable domain HTTPS reverse proxy with security headers and 25 MB upload limit. |
| `deploy/postgres-init-least-privilege.sql` | Least-privilege SQL grant script for `docusense_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE`). |
| `server/src/smoke/stagingSmoke.ts` | 8-step automated staging smoke test (`npm run test:smoke` in `server/`). |
| `server/package.json` | Added `test:smoke` script. |
| `DEPLOYMENT.md` | Updated with single-instance staging architecture, `docusense_app` setup, HTTPS, and coordinated backup/restore procedure. |

---

## 3. Persistent Receipt Storage & Database Configuration

- **Storage:** `app_storage` volume mounts `/app/storage`, persisting both `/app/storage/documents` and `/app/storage/expense_receipts` across container restarts. `paddle_models` volume mounts `/root/.paddlex` to avoid re-downloading models.
- **Database:** `docusense_app` has `SELECT, INSERT, UPDATE, DELETE` on `public` tables and `USAGE, SELECT` on sequences (`usesuper: false`).

---

## 4. Verification Results

| Check | Result |
| :--- | :--- |
| **Staging Smoke Test (`npm run test:smoke` in `server/`)** | **Passed (`8/8`):** Health (`ok: true`, `pythonAvailable: true`, `databaseConnected: true`), User A & B registration, Login, `bills.jpeg` OCR execution, Expense & receipt upload, Expense & receipt retrieval, User B isolation (`404`), Cleanup & Logout (`51s`) |
| **Backend Production Build (`tsc`)** | **Passed** (`exit code 0`) |
| **Frontend Production Build (`tsc -b && vite build`)** | **Passed** (`✓ 2183 modules`) |
| **Previously Verified Suites (unchanged app code)** | Backend unit/security (`3/3`), Frontend unit (`8/8`), Playwright E2E (`4/4`), Python OCR (`36/36`) |

---

## 5. Remaining Deployment Requirements (Before Public Launch)

1. Provision a target staging/production host (≥ 2–4 vCPUs, ≥ 4–8 GB RAM) with Docker & Docker Compose and point DNS `A`/`AAAA` records for `APP_DOMAIN`.
2. Populate root `.env` with strong generated `POSTGRES_PASSWORD` and `APP_DB_PASSWORD`, and execute `deploy/postgres-init-least-privilege.sql` on initial database creation.
3. Run `docker compose up -d --build` on the target host and execute `STAGING_BASE_URL=https://<APP_DOMAIN> npm run test:smoke` against the live staging container.
4. Test the documented `pg_dump` / `pg_restore` + `app_storage` backup/restore procedure in an isolated staging/test host.

# DocuSense Spend — Single-Server Staging Deployment Guide

## 1. Architecture & Single-Instance Requirement
DocuSense Spend runs **React (built static bundle) + Express (Node.js 20) + Python 3.11 PaddleOCR CPU + PostgreSQL 16 + Caddy HTTPS Reverse Proxy**.

- **CPU / RAM:** ≥ 2–4 vCPUs (x86_64), ≥ 4–8 GB RAM for sequential `PP-StructureV3` + `PP-OCRv6_small` CPU inference.
- **Single-Instance Constraint:** Because the OCR job queue (`jobs` map) and auth/OCR rate limiters (`createAuthRateLimiter`) are in-memory, **run exactly 1 `docusense` backend instance**. Scaling horizontally requires moving jobs and rate limits to Redis.

---

## 2. Environment Configuration
1. Copy root `.env.example` → `.env` (for `docker-compose.yml`):
   - `APP_DOMAIN`: Your staging hostname (e.g. `staging.yourdomain.com`)
   - `CORS_ORIGIN`: `https://${APP_DOMAIN}`
   - `POSTGRES_DB`, `POSTGRES_USER` (`docusense_owner`), `POSTGRES_PASSWORD`
   - `APP_DB_USER` (`docusense_app`), `APP_DB_PASSWORD`
2. Never commit `.env` or `server/.env`.

---

## 3. Database & Least-Privilege Role Setup
- **Migrations:** Run `npx prisma migrate deploy` using the schema-owner role (`MIGRATION_DATABASE_URL`), **not** the runtime `docusense_app` role.
- **Runtime Role:** Create the non-superuser `docusense_app` role using `deploy/postgres-init-least-privilege.sql` (`NOSUPERUSER NOCREATEDB NOCREATEROLE`, `SELECT, INSERT, UPDATE, DELETE` on `public` tables, `USAGE, SELECT` on sequences).
- **Health Check:** `GET /api/health` verifies `{ ok, engine, pythonAvailable, databaseConnected }` without exposing credentials or paths.

---

## 4. Persistent Storage & HTTPS Reverse Proxy
- **Docker Volumes:**
  - `postgres_data` → `/var/lib/postgresql/data`
  - `app_storage` → `/app/storage` (persists `/app/storage/documents` and `/app/storage/expense_receipts`)
  - `paddle_models` → `/root/.paddlex` (caches downloaded PaddleX/PaddleOCR models across restarts)
  - `caddy_data`, `caddy_config` → TLS certificates
- **HTTPS (`deploy/Caddyfile`):** Terminates TLS on `:443`, forwards `X-Forwarded-Proto` / `X-Forwarded-Host` to `docusense:3001` (`trust proxy = 1` in `NODE_ENV=production`), enabling `HttpOnly; Secure; SameSite=Lax` cookies.

---

## 5. Coordinated Backup & Restore Procedure
1. **Backup (quiesce writes first):**
   ```bash
   pg_dump -h localhost -U docusense_owner -F c -f docusense_$(date +%F).dump docusense
   tar -czf app_storage_$(date +%F).tar.gz -C /var/lib/docker/volumes/doc-intelligence-studio_app_storage/_data .
   ```
   Also archive `server/prisma/migrations/`.
2. **Restore (verify in an isolated test environment first):**
   ```bash
   pg_restore -h localhost -U docusense_owner -d docusense_restore docusense_YYYY-MM-DD.dump
   tar -xzf app_storage_YYYY-MM-DD.tar.gz -C /target/storage/
   ```
   Re-verify `docusense_app` grants and run `npm run test:smoke` in `server/`.

---

## 6. Staging Smoke Test
With the stack running:
```bash
cd server
STAGING_BASE_URL=http://localhost:3001 npm run test:smoke
```

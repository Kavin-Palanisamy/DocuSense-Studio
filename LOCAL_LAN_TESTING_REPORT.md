# DocuSense Spend — Temporary Local-Network (LAN) Testing Report

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Python OCR Engine:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model` (frozen baseline preserved)  
**Detected Wi-Fi IPv4:** `10.198.92.192` (`Wi-Fi`, `/24`)  
**Phone Testing URL:** `http://10.198.92.192:5173`  
**Wi-Fi Profile:** `vivo T3x 5G 6` (currently **`Public`** — switch to **`Private`** before adding the narrow port-`5173` firewall rule)

---

## 1. Configuration Changes Made

| File | Change |
| :--- | :--- |
| `package.json` | Added `"dev:lan": "vite --host 0.0.0.0 --port 5173 --strictPort"`. Preserved `"dev": "vite"` unchanged. |
| `vite.config.ts` | Added `xfwd: true` to `server.proxy['/api']` (`target: 'http://localhost:3001'`, `changeOrigin: true`). |
| `e2e/docusense-spend.spec.ts` | Wrapped Test 4 (mocked API failure routes) in `browser.newContext({ serviceWorkers: 'block' })` so Playwright's `page.route` intercepts `/api/*` deterministically instead of the active Service Worker forwarding them to the real backend. |
| `LOCAL_LAN_TESTING.md` | Created step-by-step LAN setup guide, narrow Private-profile firewall rule for TCP `5173` only, server stop steps, and HTTP PWA limitations. |

No changes were made to the PaddleOCR model, PostgreSQL schema, Express authentication/security logic, `server/.env`, or production Docker/Caddy configuration.

---

## 2. Verification Matrix

| Check | Status | Verified Result |
| :--- | :---: | :--- |
| **Backend TypeScript Build (`server` `tsc`)** | **PASS** | `exit code 0` |
| **Frontend Production Build (`tsc -b && vite build`)** | **PASS** | `✓ 2188 modules`, `✓ built in 2.52s`, `exit code 0` |
| **Backend Unit & Security Tests (`tsx --test`)** | **PASS (`3/3`)** | 15 auth/CSRF/rate-limit/isolation scenarios, magic-byte/SHA-256/path traversal, `category_extraction.json` assembly (`4.55s`) |
| **Frontend Unit Tests (`tsx --test`)** | **PASS (`13/13`)** | `pwaManager.test.ts`, `imageCapture.test.ts`, `spendPlatform.test.ts`, `analyzeApi.test.ts` (`10.35s`) |
| **Relative `/api` & Insecure-Context Audit** | **PASS** | `0` hardcoded `localhost`/`3001` URLs in `src/`; `crypto.subtle`, `crypto.randomUUID`, and `serviceWorker` all guarded |
| **LAN Proxy Health Checks** | **PASS** | `http://localhost:5173/api/health` → `200` (`ACAO: http://localhost:5173`); `http://10.198.92.192:5173/api/health` → `200` (`ACAO: null`, same-origin proxy); untrusted origin `http://evil.example` → `ACAO: null` |
| **Cookie & CSRF Security Verification** | **PASS** | Dev (`http://10.198.92.192:5173`): `ds_session` (`HttpOnly`, `SameSite=Lax`, `secure: false`), `ds_csrf` (`SameSite=Lax`, `secure: false`); `POST /api/auth/logout` without CSRF → `403`, with CSRF → `200`. Prod (`NODE_ENV=production`): both cookies `secure: true`. `/storage/expense_receipts/` returns SPA HTML fallback only (no directory/file exposure) |
| **Socket & Firewall Audit** | **Verified** | Vite `dev:lan` listens on `0.0.0.0:5173`. Default Windows PostgreSQL (`5432`) and Express (`3001`) listen on `0.0.0.0`/`::` at the OS socket layer; no inbound allow rules exist for `5173`, `3001`, or `5432`. **Do not** add allow rules for `3001` or `5432` |
| **Direct LAN IP Mobile Playwright Checks (`http://10.198.92.192:5173`)** | **PASS (with note)** | Confirmed `isSecureContext: false`, `hasCryptoSubtle: false`, `hasServiceWorker: false`. Verified Register & Dashboard, Take Photo (`accept="image/*"`, `capture="environment"`), Gallery upload & preview/remove, real PaddleOCR via Vite LAN proxy (`$220.00`), Expense save (`POST /expenses -> 201`), receipt fetch (`GET /expenses/.../receipt -> 200`), Logout, Re-login, and zero horizontal overflow at `390×844` *(initial script hung during Windows `execFileSync` cleanup after `GET /receipt -> 200`; re-ran logout/re-login/overflow and cleaned up test users & receipt file: `2` users, `1` receipt removed)* |
| **Playwright Mobile Camera Suite (`e2e/mobile-camera-upload.spec.ts`)** | **PASS (`3/3`)** | `1.4m` (all 3 tests passed including full OCR, rotation, validation, and 6-viewport overflow) |
| **Playwright Desktop Regression (`e2e/docusense-spend.spec.ts`)** | **PASS (`4/4`)** | `2.0m` (auth, real `bills.jpeg` OCR & isolation, responsive viewports, and mocked failure scenarios with `serviceWorkers: 'block'`) |
| **Physical Android Phone Test** | **NOT RUN (User Action)** | Must be tested directly on your actual Android phone over Wi-Fi (camera capture, touch ergonomics) |

---

## 3. PWA / Service Worker Limitation on HTTP LAN

Opening `http://10.198.92.192:5173` on Android Chrome is **not a secure context** (`window.isSecureContext === false`, confirmed in Playwright). Therefore:
- Service Worker registration, offline caching, `beforeinstallprompt`, PWA Home Screen installation, and TWA **do not work** on this HTTP LAN setup.
- `crypto.subtle` is unavailable (duplicate SHA-256 hashing gracefully returns `null` and falls back to merchant + date + amount checks).
- The existing `<input type="file" accept="image/*" capture="environment">` camera file picker must be verified manually on your physical Android device.

---

## 4. Cleanup & Firewall Reminders

- No firewall rules were automatically created.
- Temporary verification dev servers were stopped so ports `3001` and `5173` are ready for you to start cleanly.
- If you add the narrow Private-network firewall rule for TCP `5173` documented in `LOCAL_LAN_TESTING.md`, remove it after testing with:
  ```powershell
  Remove-NetFirewallRule -DisplayName "DocuSense Vite LAN Dev (5173 Private)"
  ```

# DocuSense Spend v1.0.0 — Family Beta Android APK Release Report

**Application Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Android TWA Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio\android`

---

## 1. Android Architecture & Identity

DocuSense Spend for Android uses **Trusted Web Activity (TWA)** via **Bubblewrap** wrapping the existing HTTPS Progressive Web App (`public/manifest.webmanifest` + `public/sw.js`) — no React Native or separate native UI is used.

| Property | Value |
| :--- | :--- |
| **Application Name** | `DocuSense Spend` |
| **Short / Launcher Name** | `DocuSense` |
| **Package Identifier** | `com.docusense.spend` (configurable prior to first release; permanent once distributed) |
| **Initial Version** | `1.0.0` (`appVersionCode: 1`) |
| **Default Launch URL** | `https://YOUR_CONFIGURED_DOMAIN/overview` |
| **Display Mode** | `standalone` |
| **Theme / Background** | `#0F6CBD` / `#F5F5F5` |
| **Icons** | `192×192`, `512×512`, `512×512` maskable PNG |

---

## 2. Bubblewrap & Build Configuration

- **`android/twa-manifest.template.json`:** Configured with `com.docusense.spend`, `startUrl: "/overview"`, `1.0.0` (`appVersionCode: 1`), `"Scan Receipt"` app shortcut (`/add-expense`), and placeholder `YOUR_CONFIGURED_DOMAIN`.
- **`android/build-android.ps1`:** Automates:
  - Production frontend build (`npm run build`).
  - Release keystore creation outside Git (`$env:USERPROFILE\.docusense-signing\docusense-release.keystore`, alias `docusense-release`) without printing passwords.
  - SHA-256 fingerprint extraction (`keytool -list -v`).
  - Bubblewrap project init (`npx @bubblewrap/cli init --manifest=https://<Domain>/manifest.webmanifest`), sync (`update`), signed APK build (`build`), signature verification (`apksigner verify`), and ADB install (`adb install -r`).
  - Explicitly blocks `localhost`, `127.0.0.1`, or `YOUR_CONFIGURED_DOMAIN`.
- **`.gitignore`:** Updated to exclude `*.keystore`, `*.jks`, `signing.properties`, `android/keys/`, `android/*.apk`, `android/*.aab`, and `android/app/build/`.

---

## 3. Signing & Digital Asset Links Status

- **Signing Keystore:** **Not generated yet** (`keytool` is not in PATH on this workstation, and the release domain is not hosted yet). Must be generated once and backed up securely offline so future updates keep the same package ID and signing certificate.
- **Digital Asset Links (`GET /.well-known/assetlinks.json`):**
  - Implemented in `server/src/index.ts` as a public, unauthenticated JSON endpoint (`Cache-Control: public, max-age=300`, no redirects through Caddy).
  - Returns `404` when `ANDROID_SHA256_FINGERPRINT` is unset (never fabricates a fingerprint) and `200 application/json` with `delegate_permission/common.handle_all_urls` when configured via `.env` (`ANDROID_PACKAGE_ID`, `ANDROID_SHA256_FINGERPRINT`) in `docker-compose.yml` / `.env.example`.

---

## 4. Build, Verification & APK Status

| Check | Status |
| :--- | :--- |
| **Backend Production Build (`server` `tsc`)** | **Passed** (`exit code 0`) |
| **Frontend Production Build (`tsc -b && vite build`)** | **Passed** (`✓ 2188 modules`, `✓ built in 3.36s`, `exit code 0`) |
| **`/.well-known/assetlinks.json` Endpoint Verification** | **Verified** (`404` when unconfigured; `200 application/json` with `com.docusense.spend` when configured) |
| **Signed Android APK (`android/app-release-signed.apk`)** | **Not Generated** (blocked by missing live HTTPS staging domain, `keytool` in PATH, and `@bubblewrap/cli` / Android SDK) |
| **Physical Android Device Testing** | **Not Executed** (requires live HTTPS staging + generated APK) |

---

## 5. Future Update Strategy

- **Web Updates (No APK Rebuild):** Changes to React UI, Express API, and PaddleOCR deploy directly on the server; users receive updates via the Service Worker **Update App** flow.
- **Android Wrapper Updates (New Signed APK):** Changes to `packageId`, TWA icons, `startUrl`, shortcuts, or native manifest require incrementing `appVersionCode` in `twa-manifest.json`, running `.\build-android.ps1 -Domain <domain> -Sync -Build -Verify`, and signing with the **exact same keystore**.

---

## 6. Real-Device Family Beta Testing Checklist (Execute After Staging & APK Build)

- [ ] Install `android/app-release-signed.apk` on Android device (`adb install -r` or direct APK install).
- [ ] Verify **DocuSense** launcher icon and full-screen standalone launch (no Chrome URL bar — confirms `/.well-known/assetlinks.json` verified).
- [ ] Register / log in with separate family member accounts and verify user-level expense/receipt isolation.
- [ ] Test **Take Photo** (camera permission + rear capture), preview + **Rotate Image**, **Upload from Device** (gallery + PDF), and PaddleOCR extraction.
- [ ] Confirm expense, verify **Transactions** history and original receipt retrieval, restart app, and verify session persistence and **Sign out**.

---

## 7. Remaining Deployment Requirements

1. Provision the private HTTPS staging server (`APP_DOMAIN` DNS + Caddy TLS + Docker Compose).
2. Ensure JDK `keytool`, Android SDK (`apksigner`, `adb`), and `@bubblewrap/cli` are available on the build machine.
3. Run `.\android\build-android.ps1 -Domain <your-staging-domain> -Init`, copy the generated SHA-256 fingerprint into `.env` (`ANDROID_SHA256_FINGERPRINT`), reload the server, and run `.\android\build-android.ps1 -Domain <your-staging-domain> -Build -Verify`.

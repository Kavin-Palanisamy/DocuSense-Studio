# DocuSense Spend v1.0.0 — Android Release Prerequisites Report

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Android TWA Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio\android`  
**Reference Report:** `DOCUSENSE_ANDROID_RELEASE_REPORT.md`

---

## 1. Prerequisite Verification Matrix

| # | Requirement | Status | Verified Details |
| :-: | :--- | :---: | :--- |
| 1 | **Java JDK** | **PASS (with env note)** | `java 17.0.20.1` and `javac 17.0.20.1` installed at `C:\Program Files\Java\jdk-17.0.20.1`. `JAVA_HOME` is currently unset. |
| 2 | **`keytool` Availability** | **PASS (not on `PATH`)** | Located at `C:\Program Files\Java\jdk-17.0.20.1\bin\keytool.exe` (not on system `PATH`). |
| 3 | **Android SDK & Build Tools** | **PASS (not on `PATH`)** | Installed at `C:\Users\kavin\AppData\Local\Android\Sdk` with `build-tools\34.0.0` & `36.0.0`, `platform-tools\adb.exe`, and `apksigner.bat` in both build-tools versions. `ANDROID_HOME` and `ANDROID_SDK_ROOT` are currently unset. |
| 4 | **Bubblewrap CLI** | **BLOCKED** | `@bubblewrap/cli` is not installed globally or locally (`npm list -g @bubblewrap/cli` returned `ENOENT` on global npm prefix). |
| 5 | **Docker & Docker Compose** | **BLOCKED** | `docker` and `docker compose` are not installed on this workstation. |
| 6 | **Root `.env` Configuration** | **BLOCKED** | Root `.env` does **not** exist (`False`). `server/.env` exists (`PORT` and `CORS_ORIGIN` set; no `ANDROID_PACKAGE_ID` or `ANDROID_SHA256_FINGERPRINT` configured). No secrets were printed. |
| 7 | **Application Package Identifier** | **PASS** | `com.docusense.spend` consistently set in `android/twa-manifest.template.json`, `docker-compose.yml`, `.env.example`, and `server/src/index.ts`. |
| 8 | **TWA Start URL & PWA Manifest** | **PASS** | `public/manifest.webmanifest` verified: `name: "DocuSense Spend"`, `short_name: "DocuSense"`, `start_url: "/overview"`, `scope: "/"`, `display: "standalone"`, `theme_color: "#0F6CBD"`, `background_color: "#F5F5F5"`, and `192×192`, `512×512`, `512×512 maskable` PNG icons. `android/twa-manifest.template.json` uses placeholder `https://YOUR_CONFIGURED_DOMAIN/overview` (not `localhost`). |
| 9 | **Digital Asset Links (`/.well-known/assetlinks.json`)** | **PASS (logic) / BLOCKED (prod)** | Endpoint verified locally against `server/dist/index.js`: returns HTTP `404` (`application/json`) when `ANDROID_SHA256_FINGERPRINT` is unset, and HTTP `200` (`application/json; charset=utf-8`), no redirect, no auth, `delegate_permission/common.handle_all_urls`, and `package_name: "com.docusense.spend"` when configured in memory. **Blocked for production** until a real keystore SHA-256 fingerprint and live HTTPS domain are configured. |
| 10 | **Release Signing Keystore** | **BLOCKED** | No keystore exists at `C:\Users\kavin\.docusense-signing\docusense-release.keystore` and no `*.keystore` / `*.jks` files exist inside the repository. |
| 11 | **Signed Android APK (`android/app-release-signed.apk`)** | **BLOCKED** | No `.apk` files exist under `android/`. Not generated because the live HTTPS staging domain and release keystore are not yet configured. |

---

## 2. Exact Asset Links Test Output (In-Memory Verification Only)

No real fingerprint was invented or saved to disk:

- **Unconfigured:** `404 application/json; charset=utf-8` — `{"error":"Digital Asset Links not configured. Set ANDROID_SHA256_FINGERPRINT in environment."}`
- **Configured (temporary in-memory test value):** `200 application/json; charset=utf-8` — `[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.docusense.spend","sha256_cert_fingerprints":["TEST:FINGERPRINT:NOT:REAL"]}}]`

---

## 3. Exact Next Actions to Complete Release

### A. Configure Local Tooling Environment (One-Time)
Add the existing JDK 17 and Android SDK paths to your PowerShell session (or Windows Environment Variables):
```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17.0.20.1"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\build-tools\34.0.0;$env:Path"
```

### B. Generate Release Keystore Securely (Outside Git, Do Not Overwrite)
Once `com.docusense.spend` is finalized as the permanent package ID:
```powershell
New-Item -ItemType Directory -Path "$env:USERPROFILE\.docusense-signing" -Force | Out-Null
keytool -genkeypair -v -keystore "$env:USERPROFILE\.docusense-signing\docusense-release.keystore" -alias docusense-release -keyalg RSA -keysize 2048 -validity 10000
keytool -list -v -keystore "$env:USERPROFILE\.docusense-signing\docusense-release.keystore" -alias docusense-release | Select-String "SHA256:"
```
Back up the `.keystore` file, alias (`docusense-release`), and password in an encrypted password manager / offline backup. **Never commit the keystore or password to Git.**

### C. Deploy Private HTTPS Staging Server
On a Linux staging host with Docker & Docker Compose:
1. Copy `.env.example` to `.env` and populate `APP_DOMAIN`, `CORS_ORIGIN=https://<APP_DOMAIN>`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `ANDROID_PACKAGE_ID=com.docusense.spend`, and `ANDROID_SHA256_FINGERPRINT=<SHA256_FROM_STEP_B>`.
2. Run `docker compose up -d --build` and confirm `https://<APP_DOMAIN>/.well-known/assetlinks.json` returns HTTP `200` (`application/json`) with no redirect and no auth.

### D. Initialize, Build, Verify, and Install Signed APK
```powershell
cd C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio\android
.\build-android.ps1 -Domain <your-staging-domain> -Init
.\build-android.ps1 -Domain <your-staging-domain> -Build -Verify
.\build-android.ps1 -Domain <your-staging-domain> -Install
```

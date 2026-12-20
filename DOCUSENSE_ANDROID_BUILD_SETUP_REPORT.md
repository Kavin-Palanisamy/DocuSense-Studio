# DocuSense Spend — Android Build Environment Setup Report

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Package Identifier:** `com.docusense.spend`  
**Release Target:** `1.0.0` (`appVersionCode: 1`) — Family Beta (TWA / Bubblewrap)

---

## 1. Environment Configuration & Verification Matrix

All environment variables were persisted at the **Windows User** scope (`HKCU\Environment`) and verified in a fresh environment load simulating a new terminal. *(Restart any already-open terminal or IDE window to pick up the updated User `PATH`.)*

| # | Check | Status | Verified Details |
| :-: | :--- | :---: | :--- |
| 1 | **`JAVA_HOME`** | **PASS** | Persisted as `C:\Program Files\Java\jdk-17.0.20.1` |
| 2 | **`ANDROID_HOME`** | **PASS** | Persisted as `C:\Users\kavin\AppData\Local\Android\Sdk` |
| 3 | **`ANDROID_SDK_ROOT`** | **PASS** | Persisted as `C:\Users\kavin\AppData\Local\Android\Sdk` |
| 4 | **User `PATH` Entries** | **PASS** | Added `C:\Program Files\Java\jdk-17.0.20.1\bin`, `C:\Users\kavin\AppData\Local\Android\Sdk\platform-tools`, and `C:\Users\kavin\AppData\Local\Android\Sdk\build-tools\34.0.0` (`C:\Users\kavin\AppData\Roaming\npm` already present) |
| 5 | **`java` & `javac`** | **PASS** | `java version "17.0.20.1"` / `javac 17.0.20.1` (`C:\Program Files\Common Files\Oracle\Java\javapath\`) |
| 6 | **`keytool`** | **PASS** | `Key and Certificate Management Tool` (`C:\Program Files\Java\jdk-17.0.20.1\bin\keytool.exe`) |
| 7 | **`adb`** | **PASS** | `Android Debug Bridge version 1.0.41` / `37.0.1-15733141` (`C:\Users\kavin\AppData\Local\Android\Sdk\platform-tools\adb.exe`) |
| 8 | **`apksigner`** | **PASS** | `0.9` (`C:\Users\kavin\AppData\Local\Android\Sdk\build-tools\34.0.0\apksigner.bat`) |
| 9 | **`@bubblewrap/cli` Global Install** | **PASS** | Installed `@bubblewrap/cli@1.28.1` globally (`added 303 packages in 2m`); `bubblewrap.ps1` in `C:\Users\kavin\AppData\Roaming\npm\` |
| 10 | **Bubblewrap JDK/SDK Config** | **PASS** | `C:\Users\kavin\.bubblewrap\config.json` written as UTF-8 (no BOM) pointing to existing JDK 17 and Android SDK; `bubblewrap --version` returns `version 1.28.1` non-interactively |
| 11 | **External Signing Directory** | **PASS** | Created `C:\Users\kavin\.docusense-signing` outside the Git repository |
| 12 | **Release Keystore** | **BLOCKED (User Action)** | `C:\Users\kavin\.docusense-signing\docusense-release.keystore` does not exist yet (requires interactive password entry; see Section 2). `0` keystores/APKs exist inside the repository |
| 13 | **Package ID & Config Consistency** | **PASS** | `com.docusense.spend` matches across `android/twa-manifest.template.json`, `android/build-android.ps1`, `docker-compose.yml`, `.env.example`, and `server/src/index.ts`. Fixed `signingKey.path` in `android/twa-manifest.template.json` to `C:/Users/kavin/.docusense-signing/docusense-release.keystore` |
| 14 | **PWA Manifest** | **PASS** | `public/manifest.webmanifest` verified (`name: "DocuSense Spend"`, `short_name: "DocuSense"`, `start_url: "/overview"`, `scope: "/"`, `display: "standalone"`, `theme_color: "#0F6CBD"`, `background_color: "#F5F5F5"`, `192×192`, `512×512`, and `512×512 maskable` PNG icons) |
| 15 | **Docker & Docker Compose** | **BLOCKED** | Not installed on this workstation |
| 16 | **Root `.env` & HTTPS Staging Domain** | **BLOCKED** | Root `.env` does not exist; no live HTTPS staging URL configured |
| 17 | **Bubblewrap Init & Signed APK** | **BLOCKED (By Policy)** | Intentionally **not** initialized against localhost or a fake domain, and no APK was generated |

> **Installed SDK Components:** `build-tools`: `34.0.0`, `36.0.0`; `platforms`: `android-34`, `android-35`, `android-37.0`.

---

## 2. Interactive Release Keystore Generation (No Hardcoded Passwords)

Run these commands in a **new** PowerShell terminal (after confirming `com.docusense.spend` is permanent):

```powershell
# 1. Generate the release keystore interactively (you will be prompted for a strong password and DN fields)
keytool -genkeypair -v `
  -keystore "$env:USERPROFILE\.docusense-signing\docusense-release.keystore" `
  -alias docusense-release `
  -keyalg RSA `
  -keysize 2048 `
  -validity 10000

# 2. Verify certificate metadata & extract the SHA-256 fingerprint (for ANDROID_SHA256_FINGERPRINT)
keytool -list -v `
  -keystore "$env:USERPROFILE\.docusense-signing\docusense-release.keystore" `
  -alias docusense-release | Select-String "Alias name:|Owner:|Valid from:|SHA256:"
```

- Do **not** overwrite the keystore once created; future direct-APK updates to family devices require the exact same package ID and signing key.
- `.gitignore` already excludes `*.keystore`, `*.jks`, `signing.properties`, `android/keys/`, `android/*.apk`, `android/*.aab`, and `android/app/build/`.

---

## 3. Two Secure Backup Procedures for the Release Keystore

1. **Primary Backup — Encrypted Password Manager / Cloud Vault:**
   - Store `docusense-release.keystore` as an encrypted file attachment in a password manager (e.g., Bitwarden, 1Password, KeePassXC).
   - In the same vault entry, record the key alias (`docusense-release`), keystore/key password, package ID (`com.docusense.spend`), and verified `SHA256:` certificate fingerprint.
2. **Secondary Backup — Offline Encrypted Removable Media:**
   - Copy `docusense-release.keystore` into an encrypted archive (e.g., BitLocker To Go, VeraCrypt, or AES-256 7-Zip archive) on a dedicated USB flash drive stored separately from your development PC.
   - Periodically verify you can open the backup and list certificate metadata with `keytool -list -keystore <backup-path> -alias docusense-release` without printing the password.

---

## 4. Remaining Staging Deployment & APK Build Requirements

1. **Provision HTTPS Staging Host:** Linux host (≥ 2–4 vCPUs, ≥ 4–8 GB RAM) with Docker & Docker Compose and ports `80`/`443` open.
2. **Configure Domain & DNS:** Point your real staging domain (`APP_DOMAIN`) `A`/`AAAA` records to the staging host for Caddy automatic TLS.
3. **Populate Root `.env` on Staging Host:** Copy `.env.example` → `.env`, set `APP_DOMAIN`, `CORS_ORIGIN=https://<APP_DOMAIN>`, strong `POSTGRES_PASSWORD` & `APP_DB_PASSWORD`, `ANDROID_PACKAGE_ID=com.docusense.spend`, and `ANDROID_SHA256_FINGERPRINT=<SHA256_FROM_SECTION_2>`.
4. **Deploy & Verify Digital Asset Links:** Run `docker compose up -d --build` (and apply `deploy/postgres-init-least-privilege.sql`), then confirm `https://<APP_DOMAIN>/.well-known/assetlinks.json` returns HTTP `200` (`application/json`) with no redirects or auth.
5. **Initialize, Build, Verify, and Install APK** (from a new PowerShell terminal):
   ```powershell
   cd C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio\android
   .\build-android.ps1 -Domain <your-staging-domain> -Init
   .\build-android.ps1 -Domain <your-staging-domain> -Build -Verify
   .\build-android.ps1 -Domain <your-staging-domain> -Install
   ```
   *(Never pass `localhost` or `127.0.0.1`.)*

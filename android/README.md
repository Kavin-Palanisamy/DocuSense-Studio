# DocuSense Spend — Android TWA (Bubblewrap) Release Guide

- **App Name:** DocuSense Spend (`DocuSense`)
- **Package ID:** `com.docusense.spend` (permanent after first distribution)
- **Version:** `1.0.0` (`versionCode: 1`)
- **Launch URL:** `https://YOUR_CONFIGURED_DOMAIN/overview`

## Prerequisites (Run After HTTPS Staging Is Live)
1. Java JDK 17 (`keytool` on `PATH`)
2. Android SDK (`apksigner`, `adb`) — Bubblewrap can also install JDK/Android SDK on first `init`.
3. Live HTTPS staging deployment at `https://YOUR_CONFIGURED_DOMAIN`.

## Step-by-Step Release Commands
1. **Generate keystore (once, outside Git) & read SHA-256 fingerprint:**
   ```powershell
   .\build-android.ps1 -Domain staging.yourdomain.com -Init
   ```
   Copy the printed `SHA256:` fingerprint into the server's root `.env`:
   ```env
   ANDROID_PACKAGE_ID=com.docusense.spend
   ANDROID_SHA256_FINGERPRINT=AA:BB:CC:...
   ```
   Restart/reload the staging server and verify `https://staging.yourdomain.com/.well-known/assetlinks.json` returns `200 OK` (`application/json`) without redirects or auth.

2. **Build & Verify Signed APK (`android/app-release-signed.apk`):**
   ```powershell
   .\build-android.ps1 -Domain staging.yourdomain.com -Build -Verify
   ```

3. **Install on Android Device via USB Debugging:**
   ```powershell
   .\build-android.ps1 -Domain staging.yourdomain.com -Install
   ```

## Keystore Backup & Update Strategy
- **Keystore Backup:** Store `docusense-release.keystore`, alias (`docusense-release`), and passwords in an encrypted password manager / offline backup. **Never commit keystores or passwords to Git.** Losing the keystore breaks direct-APK upgrades for all family devices.
- **Web Updates:** React UI, Express API, and PaddleOCR changes deploy on the server with zero APK rebuild (subject to Service Worker update flow).
- **Android Wrapper Updates:** Changing `packageId`, icons, `startUrl`, or TWA settings requires incrementing `appVersionCode` in `twa-manifest.json`, running `-Sync -Build -Verify`, and signing with the **exact same keystore**.

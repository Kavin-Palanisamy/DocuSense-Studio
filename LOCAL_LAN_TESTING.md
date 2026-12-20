# DocuSense Spend — Temporary Local-Network (LAN) Testing Guide

This guide explains how to temporarily access **DocuSense Spend** from an Android phone on the same Wi-Fi network for manual mobile UI and camera-input testing.

> **Security Notice:** Use this setup **only** on a trusted home Wi-Fi network or personal hotspot. Never configure router port forwarding, never expose ports `3001` or `5432`, and remove the temporary firewall rule when testing is complete.

---

## 1. Identify Your Laptop's Wi-Fi IPv4 Address

Run in PowerShell:
```powershell
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object InterfaceAlias, IPAddress
```
*(Or run `ipconfig` and read **IPv4 Address** under your active Wi-Fi adapter.)*

- **Detected during setup:** `10.198.92.192` (`Wi-Fi`, subnet `/24`). Re-check whenever you change networks or reconnect, because DHCP addresses can change.

---

## 2. Start the Express Backend (Terminal 1)

```powershell
Set-Location "C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio\server"
npm run dev
```
Wait until you see: `DocuSense backend listening on http://localhost:3001`.

- **Authentication & Security:** In local dev (`NODE_ENV` unset / `development`), session cookies remain `HttpOnly`, `SameSite=Lax`, with `Secure=false` so HTTP LAN login works. Production (`NODE_ENV=production`) keeps `Secure=true`. CSRF validation (`ds_csrf` cookie + `X-CSRF-Token`), rate limiting, and per-user ownership checks stay active.
- **No direct DB or receipt exposure:** PostgreSQL port `5432` and `server/storage/` are never exposed by Vite. *(Note: Windows PostgreSQL and Node.js `app.listen(3001)` bind to `0.0.0.0`/`::` at the OS socket layer by default — keep Windows Defender Firewall enabled with **no** inbound allow rule for ports `3001` or `5432`.)*

---

## 3. Start the Vite Frontend in LAN Mode (Terminal 2)

```powershell
Set-Location "C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio"
npm run dev:lan
```
- `dev:lan` runs `vite --host 0.0.0.0 --port 5173 --strictPort`, preserving the regular local-only `npm run dev` command.
- All frontend calls use relative `/api/...` URLs proxied by Vite (`changeOrigin: true`, `xfwd: true`) to `http://localhost:3001`, so the phone talks to the laptop through port `5173` only.

---

## 4. Connect Your Android Phone & Open the URL

1. Connect your Android phone to the **exact same Wi-Fi network** (or personal hotspot) as the laptop. Note: Some public/office Wi-Fi routers enable *client/AP isolation*, which blocks phone-to-laptop traffic.
2. Open **Chrome** on Android and navigate to:
   ```text
   http://10.198.92.192:5173
   ```
   *(Replace `10.198.92.192` with your current Wi-Fi IPv4 address from Step 1 if it changed.)*

---

## 5. Windows Defender Firewall (Narrow Private-Network Rule Only)

If your phone cannot load `http://<WIFI_IP>:5173`, check your active Wi-Fi network profile first:
```powershell
Get-NetConnectionProfile | Select-Object Name, InterfaceAlias, NetworkCategory
```
*(During setup, the active Wi-Fi profile `vivo T3x 5G 6` was set to **`Public`**. A Private-network rule will only apply after switching a trusted network to **`Private`** in Windows Settings → Network & internet → Wi-Fi → network properties → Network profile type → Private.)*

Once on a **Private** trusted network, open **PowerShell as Administrator** and add a **single temporary inbound rule for TCP port `5173` only** (do **not** open `3001`, `5432`, or `Public`):
```powershell
New-NetFirewallRule `
  -DisplayName "DocuSense Vite LAN Dev (5173 Private)" `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort 5173 `
  -Profile Private `
  -RemoteAddress LocalSubnet
```

### Remove the Temporary Firewall Rule When Done
```powershell
Remove-NetFirewallRule -DisplayName "DocuSense Vite LAN Dev (5173 Private)"
```

---

## 6. Stop Both Servers

In **Terminal 1** (backend) and **Terminal 2** (frontend), press `Ctrl + C` (confirm `Y` if prompted on Windows).

---

## 7. Important HTTP LAN Limitations (PWA / Service Worker / Camera)

- **Not a Secure Context:** Plain HTTP over a LAN IP (`http://10.198.92.192:5173`) is **not** a secure context in mobile browsers (unlike `https://` or `http://localhost`).
  - **Service Worker registration**, **offline caching**, **`beforeinstallprompt` / PWA installation**, and **TWA** will **not** function over HTTP LAN. Use the private **HTTPS staging deployment** to verify PWA/TWA installation.
  - `window.crypto.subtle` is unavailable on plain HTTP LAN; `computeFileSha256` safely returns `null` so uploads still work (duplicate detection falls back to merchant + date + amount matching), and `saveConfirmedExpense` falls back cleanly when `crypto.randomUUID` is unavailable.
- **Physical Camera Capture:** The existing `<input type="file" accept="image/*" capture="environment">` file-input capture can still work in Android Chrome over HTTP LAN, and must be tested manually on your actual Android phone.

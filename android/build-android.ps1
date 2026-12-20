<#
.SYNOPSIS
  DocuSense Spend v1.0.0 (Family Beta) — Android TWA Build & Release Script.
  Refuses to build against localhost or unconfigured domains.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Domain,

  [string]$PackageId = "com.docusense.spend",
  [string]$KeystorePath = "$env:USERPROFILE\.docusense-signing\docusense-release.keystore",
  [string]$KeyAlias = "docusense-release",
  [switch]$Init,
  [switch]$Sync,
  [switch]$Build,
  [switch]$Verify,
  [switch]$Install
)

$ErrorActionPreference = "Stop"

if ($Domain -match "^(localhost|127\.0\.0\.1|YOUR_CONFIGURED_DOMAIN)") {
  throw "Invalid domain '$Domain'. Provide your real HTTPS staging domain (never localhost)."
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$AndroidDir = $PSScriptRoot
$ManifestUrl = "https://$Domain/manifest.webmanifest"

Write-Host "[1/5] Building DocuSense Spend production frontend..."
Push-Location $RepoRoot
npm run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
Pop-Location

$KeyDir = Split-Path -Parent $KeystorePath
if (-not (Test-Path $KeyDir)) {
  New-Item -ItemType Directory -Path $KeyDir -Force | Out-Null
}

if (-not (Test-Path $KeystorePath)) {
  Write-Host "[2/5] Release keystore not found at $KeystorePath. Generating (you will be prompted for a strong password)..."
  keytool -genkeypair -v -keystore $KeystorePath -alias $KeyAlias -keyalg RSA -keysize 2048 -validity 10000
  if ($LASTEXITCODE -ne 0) { throw "Keystore generation failed." }
} else {
  Write-Host "[2/5] Using existing release keystore at $KeystorePath"
}

Write-Host "[3/5] SHA-256 certificate fingerprint (set as ANDROID_SHA256_FINGERPRINT on server):"
keytool -list -v -keystore $KeystorePath -alias $KeyAlias | Select-String "SHA256:"

if ($Init) {
  Write-Host "[4/5] Initializing Bubblewrap project from $ManifestUrl..."
  Push-Location $AndroidDir
  npx @bubblewrap/cli init --manifest=$ManifestUrl
  if ($LASTEXITCODE -ne 0) { throw "Bubblewrap init failed." }
  Pop-Location
}

if ($Sync) {
  Write-Host "[4/5] Synchronizing Android TWA project with hosted manifest..."
  Push-Location $AndroidDir
  npx @bubblewrap/cli update
  if ($LASTEXITCODE -ne 0) { throw "Bubblewrap update failed." }
  Pop-Location
}

if ($Build) {
  Write-Host "[4/5] Building signed Android APK..."
  Push-Location $AndroidDir
  npx @bubblewrap/cli build
  if ($LASTEXITCODE -ne 0) { throw "Bubblewrap build failed." }
  Pop-Location
}

$ApkPath = Join-Path $AndroidDir "app-release-signed.apk"

if ($Verify) {
  if (-not (Test-Path $ApkPath)) { throw "Signed APK not found at $ApkPath" }
  Write-Host "[5/5] Verifying APK signature..."
  apksigner verify --print-certs $ApkPath
  if ($LASTEXITCODE -ne 0) { throw "APK signature verification failed." }
}

if ($Install) {
  if (-not (Test-Path $ApkPath)) { throw "Signed APK not found at $ApkPath" }
  Write-Host "[5/5] Installing APK onto connected Android device via ADB..."
  adb install -r $ApkPath
  if ($LASTEXITCODE -ne 0) { throw "ADB install failed." }
}

Write-Host "Done. Package: $PackageId | Domain: https://$Domain"

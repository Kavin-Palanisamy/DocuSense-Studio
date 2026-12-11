# Azure Document Intelligence Integration & Test Report (Phase 3)

## 1. Backend Architecture
- **Runtime:** Node.js + Express + TypeScript (`server/`)
- **Validation & Upload:** `zod` for request validation, `multer` (`memoryStorage`, 20 MB limit) for `multipart/form-data` uploads.
- **Azure Integration:** Native `fetch` against Azure AI Document Intelligence REST API v4.0 (`api-version=2024-11-30`) with asynchronous `Operation-Location` polling and `Retry-After` support.
- **Frontend Proxy:** Vite dev server proxies `/api/*` to `http://localhost:3001`.

## 2. Files Created & Modified
### Created
- `server/package.json`, `server/tsconfig.json`, `server/.env.example`, `.gitignore`
- `server/src/config/azure.ts` — Environment configuration & `configured` check.
- `server/src/services/azureDocumentIntelligence.ts` — `submitAnalysis`, `pollAnalysisJob`, and allowed model validation.
- `server/src/routes/analyze.ts` — `GET /api/health`, `POST /api/analyze`, `GET /api/analyze/:jobId`.
- `server/src/index.ts` — Express app, CORS, Multer error handling.
- `src/services/analyzeApi.ts` — Frontend API client & `mapAzureResultToAnalysisResult`.

### Modified
- `vite.config.ts` — Added `/api` proxy to `http://localhost:3001`.
- `src/pages/AnalyzePage.tsx` — Connected `Run Analysis` to `POST /api/analyze` + polling loop.
- `src/components/Analysis/ResultsPanel.tsx` — Added `failed` error banner and live HTML table rendering.

## 3. API Routes
| Method | Route | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Returns `{ ok, azureConfigured, apiVersion }` without exposing secrets. |
| `POST` | `/api/analyze` | Validates file & `modelId`, submits bytes to Azure, returns `202` with `jobId`. |
| `GET` | `/api/analyze/:jobId` | Polls Azure `Operation-Location` and returns `running` / `succeeded` / `failed` + `result`. |

## 4. Model Mappings
- **Supported Prebuilt Models:** `prebuilt-read`, `prebuilt-layout`, `prebuilt-invoice`, `prebuilt-receipt`, `prebuilt-document`, `prebuilt-idDocument`, `prebuilt-tax.us.w2`, `prebuilt-mortgage.us.1003`.
- **Custom & Classification:** `custom-extraction` and `custom-classification` explicitly return `400` with instructions that they require trained Azure custom model IDs or `/documentClassifiers/{classifierId}:analyze`.

## 5. Security Implementation
- Azure API keys (`Ocp-Apim-Subscription-Key`) remain exclusively on the backend (`server/.env`).
- `.env` and `server/.env` are excluded via `.gitignore`.
- File MIME types and sizes (max 20 MB) are validated before forwarding.
- Document contents and patient/PII data are never logged to stdout.

## 6. Build & Test Results
- **Backend Build (`cd server && npm run build`):** Passed (`tsc`, 0 errors).
- **Frontend Build (`npm run build`):** Passed (`tsc -b && vite build`, 0 errors).
- **Endpoint Tests:**
  - `GET /api/health` -> `200 OK` (`{"ok":true,"azureConfigured":false,"apiVersion":"2024-11-30"}`).
  - `POST /api/analyze` (no file) -> `400 Bad Request`.

## 7. Remaining Limitations
- Live Azure Document Intelligence submission and polling tests could not be executed because `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT` and `AZURE_DOCUMENT_INTELLIGENCE_KEY` are not yet configured in `server/.env`.

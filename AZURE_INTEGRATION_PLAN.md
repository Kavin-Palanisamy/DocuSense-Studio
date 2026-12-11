# Azure Document Intelligence Integration Plan (Phase 3)

## 1. Overview
This document outlines the backend proxy and Azure AI Document Intelligence API integration required to connect **DocuSense Studio** (Phase 2 frontend) to genuine Azure document processing.

## 2. Backend Proxy Architecture
To keep Azure API keys and Entra ID credentials secure, the React frontend must **never** call Azure directly. Instead, implement a lightweight backend (Node.js/Express or Python/FastAPI):
- `POST /api/analyze`: Accepts `multipart/form-data` (`file`, `modelId`).
- `GET /api/analyze/:operationId`: Polls the Azure `Operation-Location` status and returns normalized `AnalysisResult` JSON.

## 3. Azure REST API Endpoints (v4.0 / `2024-11-30`)
1. **Submit Document:**
   - `POST https://{endpoint}/documentintelligence/documentModels/{modelId}:analyze?api-version=2024-11-30`
   - Headers: `Ocp-Apim-Subscription-Key: {key}` (or `Authorization: Bearer {token}`), `Content-Type: application/octet-stream` (or `application/json` for URLs).
   - Response: `202 Accepted` with `Operation-Location` header.
2. **Poll Result:**
   - `GET {Operation-Location}`
   - Poll until `status === "succeeded"` or `"failed"`.

## 4. Mapping Azure `analyzeResult` to Frontend Types
- `analyzeResult.content` -> `AnalysisResult.content`
- `analyzeResult.documents[0].fields` -> `AnalysisResult.fields` (mapping `valueString` / `content` and `confidence`)
- `analyzeResult.tables` -> `AnalysisResult.tables`
- Full `analyzeResult` -> `AnalysisResult.rawJson`

## 5. Environment Variables
```env
AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT=https://<resource>.cognitiveservices.azure.com/
AZURE_DOCUMENT_INTELLIGENCE_KEY=<your-api-key>
```

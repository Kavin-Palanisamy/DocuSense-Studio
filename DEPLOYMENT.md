# DocuSense Studio — Production Deployment Guide

## 1. Architecture & Hosting Requirements
Because DocuSense Studio executes **Python 3.11 + PaddlePaddle CPU + PaddleOCR + PyMuPDF** locally, it **cannot** be hosted on a static-only host (such as GitHub Pages or Vercel static). It requires a container/VM host (e.g., Azure Container Apps, AWS ECS/EC2, Render Docker, Railway, or self-hosted Docker) with:
- **CPU:** ≥ 2–4 vCPUs (x86_64)
- **RAM:** ≥ 4 GB recommended (8 GB comfortable for sequential `PP-StructureV3` + `PP-OCRv6_small` execution)
- **Persistent Storage:** Volumes for PostgreSQL (`postgres_data`), uploaded documents (`/app/storage/documents`), and cached PaddleX models (`/root/.paddlex`).

## 2. Environment Variables (`server/.env`)
- `PORT=3001`
- `DATABASE_URL=postgresql://<user>:<password>@<host>:5432/docusense?schema=public`
- `DOCUMENT_STORAGE_DIR=./storage/documents`
- `PADDLE_MODEL_DIR=<path-to-paddleocr-model>`
- `PADDLE_PYTHON_EXE=<path-to-python.exe>`
- `CORS_ORIGIN=https://<your-frontend-origin>`
- `PROCESS_TIMEOUT_MS=240000`

## 3. Database Migration & Build Commands
```powershell
# Backend & Prisma
cd server
npm install
npx prisma generate
npx prisma migrate deploy
npm run build

# Frontend
cd ..
npm install
npm run build
```

## 4. Health Check & Security
- **Health Endpoint:** `GET /api/health` returns `{ ok, engine, pythonAvailable, databaseConnected, azureConfigured }`.
- **Security:** Magic-byte file validation (PDF, PNG, JPEG, WEBP, TIFF, BMP), 20 MB upload cap, sequential processing mutex (`429` when busy), UUID-based storage filenames (no path traversal), no server paths or raw bill text logged.

## 5. External Requirements Before Live Cloud Deployment
- Provisioned PostgreSQL instance + `DATABASE_URL`
- Container/VM host credentials & billing
- Configured `CORS_ORIGIN` and TLS termination (reverse proxy / load balancer)

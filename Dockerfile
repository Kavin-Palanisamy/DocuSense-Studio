# Production/Staging Dockerfile for DocuSense Spend (Node.js 20 + Python 3.11 + PaddleOCR CPU)
FROM node:20-bookworm-slim AS frontend-builder
WORKDIR /app/frontend
COPY doc-intelligence-studio/package*.json ./
RUN npm ci
COPY doc-intelligence-studio/tsconfig*.json doc-intelligence-studio/vite.config.ts doc-intelligence-studio/index.html ./
COPY doc-intelligence-studio/public ./public
COPY doc-intelligence-studio/src ./src
RUN npm run build

FROM node:20-bookworm-slim AS backend-builder
WORKDIR /app/server
COPY doc-intelligence-studio/server/package*.json doc-intelligence-studio/server/prisma ./
RUN npm ci
COPY doc-intelligence-studio/server/tsconfig.json ./
COPY doc-intelligence-studio/server/src ./src
RUN npx prisma generate && npm run build

FROM python:3.11-slim-bookworm
WORKDIR /app

# Install Node.js 20 runtime & system libs for PaddleOCR / OpenCV / PyMuPDF
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl libgl1 libglib2.0-0 libgomp1 \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Python PaddleOCR CPU environment & frozen pipeline scripts
COPY paddleocr-model/ /app/paddleocr-model/
RUN python -m pip install --no-cache-dir \
    paddlepaddle paddleocr "paddlex[ocr]==3.8.0" pillow pymupdf psutil opencv-contrib-python

# Copy built backend & frontend
COPY --from=backend-builder /app/server/dist /app/server/dist
COPY --from=backend-builder /app/server/node_modules /app/server/node_modules
COPY --from=backend-builder /app/server/prisma /app/server/prisma
COPY --from=backend-builder /app/server/package.json /app/server/package.json
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

ENV NODE_ENV=production
ENV PORT=3001
ENV FRONTEND_DIST_DIR=/app/frontend/dist
ENV PADDLE_MODEL_DIR=/app/paddleocr-model
ENV PADDLE_PYTHON_EXE=/usr/local/bin/python
ENV PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True
ENV DOCUMENT_STORAGE_DIR=/app/storage/documents

RUN mkdir -p /app/storage/documents /app/storage/expense_receipts
EXPOSE 3001

# Run migrations only when MIGRATION_DATABASE_URL (schema owner) is supplied; runtime uses restricted DATABASE_URL
CMD ["sh", "-c", "cd /app/server && if [ -n \"$MIGRATION_DATABASE_URL\" ]; then DATABASE_URL=\"$MIGRATION_DATABASE_URL\" npx prisma migrate deploy; fi && node dist/index.js"]

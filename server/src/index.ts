import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { validateStartupEnv } from './config/env.js';
import analyzeRoutes from './routes/analyze.js';
import authRoutes from './routes/auth.js';
import expensesRoutes from './routes/expenses.js';
import historyRoutes from './routes/history.js';

dotenv.config();
const env = validateStartupEnv();

export const app = express();
const port = env.PORT;

app.disable('x-powered-by');
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use((req: Request, res: Response, next: NextFunction) => {
  const t0 = Date.now();
  res.on('finish', () => {
    if (env.NODE_ENV !== 'test') {
      console.log(`[http] ${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - t0}ms)`);
    }
  });
  next();
});

const allowedOrigins = env.CORS_ORIGIN
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());

// Public Digital Asset Links endpoint for Android Trusted Web Activity (TWA)
app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
  const packageName = (process.env.ANDROID_PACKAGE_ID || 'com.docusense.spend').trim();
  const rawFingerprints = (process.env.ANDROID_SHA256_FINGERPRINT || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  if (rawFingerprints.length === 0) {
    res.status(404).json({
      error: 'Digital Asset Links not configured. Set ANDROID_SHA256_FINGERPRINT in environment.',
    });
    return;
  }

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: rawFingerprints,
      },
    },
  ]);
});

app.use('/api', authRoutes);
app.use('/api', analyzeRoutes);
app.use('/api', expensesRoutes);
app.use('/api', historyRoutes);

const frontendDistDir =
  process.env.FRONTEND_DIST_DIR || path.resolve(process.cwd(), '..', 'dist');
if (env.NODE_ENV === 'production' && fs.existsSync(frontendDistDir)) {
  app.use(
    express.static(frontendDistDir, {
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith('sw.js') ||
          filePath.endsWith('manifest.webmanifest') ||
          filePath.endsWith('index.html')
        ) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'File exceeds the 20 MB upload limit.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: message });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`DocuSense backend listening on http://localhost:${port}`);
  });
}

export default app;

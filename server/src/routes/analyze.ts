import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { checkDatabaseHealth } from '../db/prisma.js';
import {
  detectFileTypeFromSignature,
  getLocalAnalysisJob,
  isPaddleOcrAvailable,
  startLocalAnalysisJob,
} from '../services/paddleOcrService.js';

const router = Router();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/tiff',
  'image/bmp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB
  },
});

const analyzeBodySchema = z.object({
  modelId: z.string().min(1, 'modelId is required'),
});

router.get('/health', async (_req: Request, res: Response) => {
  const databaseConnected = await checkDatabaseHealth();
  res.json({
    ok: true,
    engine: 'paddleocr-local',
    pythonAvailable: isPaddleOcrAvailable(),
    databaseConnected,
    azureConfigured: false,
  });
});

router.post('/analyze', upload.single('file'), (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No document file uploaded.' });
      return;
    }

    if (req.file.size === 0) {
      res.status(400).json({ error: 'Uploaded file is empty.' });
      return;
    }

    if (!ALLOWED_MIME_TYPES.has(req.file.mimetype)) {
      res.status(400).json({
        error: `Unsupported file type "${req.file.mimetype}". Supported: PDF, PNG, JPEG, WEBP, TIFF, BMP.`,
      });
      return;
    }

    const verifiedExt = detectFileTypeFromSignature(req.file.buffer);
    if (!verifiedExt) {
      res.status(400).json({
        error: 'Invalid or unrecognized file signature.',
      });
      return;
    }

    const parsed = analyzeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request body.' });
      return;
    }

    const job = startLocalAnalysisJob({
      fileBuffer: req.file.buffer,
      verifiedExt,
      modelId: parsed.data.modelId,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    res.status(202).json({
      jobId: job.jobId,
      modelId: job.modelId,
      status: job.status,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to start local document analysis.';
    const statusCode = message.includes('busy') ? 429 : message.includes('not available') ? 503 : 500;
    res.status(statusCode).json({ error: message });
  }
});

router.get('/analyze/:jobId', (req: Request, res: Response) => {
  const jobId = String(req.params.jobId);
  const job = getLocalAnalysisJob(jobId);

  if (!job) {
    res.status(404).json({ error: 'Analysis job not found.' });
    return;
  }

  res.json({
    jobId: job.jobId,
    modelId: job.modelId,
    status: job.status,
    persisted: job.persisted,
    result: job.result,
    error: job.error,
  });
});

export default router;

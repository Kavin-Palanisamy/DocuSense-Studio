import fs from 'fs';
import path from 'path';
import { Router, Response } from 'express';
import {
  requireAuth,
  requireCsrf,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  deleteScanHistoryById,
  getScanHistoryById,
  listScanHistory,
  STORAGE_DOCUMENTS_DIR,
} from '../services/historyService.js';

const router = Router();
router.use('/history', requireAuth);

router.get('/history', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;

    const scans = await listScanHistory({ search, category, date, userId: req.authUser!.id });
    res.json({ scans });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch scan history';
    const status = msg === 'DATABASE_UNAVAILABLE' ? 503 : 500;
    res.status(status).json({
      error:
        status === 503
          ? 'PostgreSQL database is not connected. Configure DATABASE_URL and run Prisma migrations.'
          : msg,
    });
  }
});

router.get('/history/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scan = await getScanHistoryById(String(req.params.id), req.authUser!.id);
    if (!scan) {
      res.status(404).json({ error: 'Scan record not found.' });
      return;
    }
    res.json({ scan });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch scan record';
    res.status(msg === 'DATABASE_UNAVAILABLE' ? 503 : 500).json({ error: msg });
  }
});

router.get('/history/:id/file', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scan = await getScanHistoryById(String(req.params.id), req.authUser!.id);
    if (!scan) {
      res.status(404).json({ error: 'Scan record not found.' });
      return;
    }
    const safeFilename = path.basename(scan.document.storedFilename);
    const fullPath = path.join(STORAGE_DOCUMENTS_DIR, safeFilename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Stored document file not found.' });
      return;
    }
    res.setHeader('Content-Type', scan.document.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load document file';
    res.status(msg === 'DATABASE_UNAVAILABLE' ? 503 : 500).json({ error: msg });
  }
});

router.delete('/history/:id', requireCsrf, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const deleted = await deleteScanHistoryById(String(req.params.id), req.authUser!.id);
    if (!deleted) {
      res.status(404).json({ error: 'Scan record not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete scan record';
    res.status(msg === 'DATABASE_UNAVAILABLE' ? 503 : 500).json({ error: msg });
  }
});

export default router;

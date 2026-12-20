import fs from 'fs';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  requireAuth,
  requireCsrf,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  createExpenseInDb,
  deleteExpenseInDb,
  getExpenseAnalyticsFromDb,
  getExpenseByIdFromDb,
  getExpenseReceiptAttachment,
  getExpenseSummaryFromDb,
  listExpensesFromDb,
  updateExpenseInDb,
} from '../services/expenseDbService.js';
import { resolveSafeReceiptPath } from '../services/expenseStorageService.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const createExpenseSchema = z.object({
  id: z.string().uuid().optional(),
  merchant: z.string().trim().min(1),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().trim().min(1),
  amountMinor: z.number().int().positive(),
  currency: z.string().trim().min(3).max(6).default('INR'),
  invoiceNumber: z.string().nullable().optional(),
  documentType: z.string().nullable().optional(),
  classificationConfidence: z.number().nullable().optional(),
  ocrConfidence: z.number().nullable().optional(),
  reviewStatus: z.enum(['verified', 'needs_review', 'manual']).default('verified'),
  needsManualReview: z.boolean().default(false),
  financialValidationStatus: z.string().nullable().optional(),
  discrepancies: z.array(z.string()).optional(),
  extractedData: z.record(z.string(), z.unknown()).nullable().optional(),
});

const patchExpenseSchema = z.object({
  merchant: z.string().trim().min(1).optional(),
  amountMinor: z.number().int().positive().optional(),
  category: z.string().trim().min(1).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reviewStatus: z.enum(['verified', 'needs_review', 'manual']).optional(),
});

function parseExpenseBody(reqBody: Record<string, unknown>) {
  const rawPayload =
    typeof reqBody.metadata === 'string' ? JSON.parse(reqBody.metadata) : reqBody;
  return createExpenseSchema.parse(rawPayload);
}

router.use('/expenses', requireAuth);

router.get('/expenses/summary', async (req: AuthenticatedRequest, res) => {
  try {
    const range = typeof req.query.range === 'string' ? req.query.range : 'month';
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const summary = await getExpenseSummaryFromDb(req.authUser!.id, range, search);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute summary' });
  }
});

router.get('/expenses/analytics', async (req: AuthenticatedRequest, res) => {
  try {
    const analytics = await getExpenseAnalyticsFromDb(req.authUser!.id);
    res.json(analytics);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute analytics' });
  }
});

router.post('/expenses/import', requireCsrf, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = parseExpenseBody(req.body as Record<string, unknown>);
    const result = await createExpenseInDb(
      req.authUser!.id,
      {
        ...parsed,
        file: req.file ? { buffer: req.file.buffer, originalname: req.file.originalname } : null,
      },
      true
    );
    res.status(result.status === 'created' ? 201 : 200).json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid expense import payload', details: err.issues });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Import failed' });
  }
});

router.get('/expenses', async (req: AuthenticatedRequest, res) => {
  try {
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'date_desc';
    const validSort = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'].includes(sortBy)
      ? (sortBy as 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc')
      : 'date_desc';
    const result = await listExpensesFromDb(req.authUser!.id, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      sortBy: validSort,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 50,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list expenses' });
  }
});

router.post('/expenses', requireCsrf, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = parseExpenseBody(req.body as Record<string, unknown>);
    const result = await createExpenseInDb(
      req.authUser!.id,
      {
        ...parsed,
        file: req.file ? { buffer: req.file.buffer, originalname: req.file.originalname } : null,
      },
      false
    );
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid expense payload', details: err.issues });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save expense' });
  }
});

router.get('/expenses/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const expense = await getExpenseByIdFromDb(req.authUser!.id, String(req.params.id));
    if (!expense) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    res.json({ expense });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch expense' });
  }
});

router.get('/expenses/:id/receipt', async (req: AuthenticatedRequest, res) => {
  try {
    const att = await getExpenseReceiptAttachment(req.authUser!.id, String(req.params.id));
    if (!att) {
      res.status(404).json({ error: 'Receipt attachment not found' });
      return;
    }
    const safePath = resolveSafeReceiptPath(att.storedFileName);
    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Receipt file missing from storage' });
      return;
    }
    res.setHeader('Content-Type', att.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${att.originalFileName.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to read receipt' });
  }
});

router.patch('/expenses/:id', requireCsrf, async (req: AuthenticatedRequest, res) => {
  try {
    const patch = patchExpenseSchema.parse(req.body);
    const updated = await updateExpenseInDb(req.authUser!.id, String(req.params.id), patch);
    if (!updated) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    res.json({ expense: updated });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid update payload', details: err.issues });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update expense' });
  }
});

router.delete('/expenses/:id', requireCsrf, async (req: AuthenticatedRequest, res) => {
  try {
    const ok = await deleteExpenseInDb(req.authUser!.id, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete expense' });
  }
});

export default router;

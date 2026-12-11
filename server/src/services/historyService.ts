import fs from 'fs';
import path from 'path';
import { getPrisma } from '../db/prisma.js';

export const STORAGE_DOCUMENTS_DIR = path.resolve(
  process.cwd(),
  process.env.DOCUMENT_STORAGE_DIR || 'storage/documents'
);

const DEFAULT_USER_ID = 'default-local-user';

async function ensureDefaultUser() {
  const prisma = getPrisma();
  if (!prisma) return null;
  return prisma.user.upsert({
    where: { id: DEFAULT_USER_ID },
    update: {},
    create: {
      id: DEFAULT_USER_ID,
      email: 'local@docusense.local',
      name: 'Local Operator',
      role: 'operator',
    },
  });
}

export async function persistScanToDatabase(params: {
  jobId: string;
  modelId: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  fileHash: string;
  storedFilename: string;
  result: Record<string, unknown>;
  userId?: string;
}): Promise<boolean> {
  const prisma = getPrisma();
  if (!prisma) return false;

  const userId = params.userId || DEFAULT_USER_ID;
  await ensureDefaultUser();

  const extractedBill = (params.result.extractedBill ?? {}) as {
    page_count?: number;
    classification?: { predicted_category?: string };
    general?: Record<string, unknown>;
    financial?: Record<string, unknown>;
    items?: Array<{
      page_number?: number;
      row: number;
      sl?: string | null;
      description?: string | null;
      quantity?: number | null;
      unit_price?: number | null;
      line_total?: number | null;
      math_valid?: boolean;
    }>;
  };
  const ocrResults = (params.result.ocrResults ?? {}) as { lines?: Array<{ text: string }> };
  const ocrText = Array.isArray(ocrResults.lines)
    ? ocrResults.lines.map((l) => l.text).join('\n')
    : null;
  const metrics = (params.result.processingMetrics ?? {}) as {
    total_processing_seconds?: number;
    peak_rss_mb?: number;
  };
  const finVal = (params.result.financialValidation ?? {}) as {
    financial_validation_status?: string;
    subtotal?: number | null;
    discount?: number | null;
    tax?: number | null;
    additional_charges?: number | null;
    grand_total?: number | null;
    sum_of_line_totals?: number | null;
    sum_matches_subtotal?: boolean;
    grand_total_formula_valid?: boolean;
    discrepancies?: string[];
  };
  const fieldEvidence = (params.result.fieldEvidence ?? {}) as {
    general?: Record<string, { value?: unknown; raw_text?: string; confidence?: number; source_page?: number; extraction_method?: string }>;
    financial?: Record<string, { value?: unknown; raw_text?: string; confidence?: number; source_page?: number; extraction_method?: string }>;
  };

  await prisma.$transaction(async (tx) => {
    const doc = await tx.document.upsert({
      where: { userId_fileHash: { userId, fileHash: params.fileHash } },
      update: {
        predictedCategory: extractedBill.classification?.predicted_category ?? null,
        pageCount: extractedBill.page_count ?? 1,
      },
      create: {
        userId,
        originalFilename: params.originalFilename,
        mimeType: params.mimeType,
        fileSizeBytes: params.fileSizeBytes,
        pageCount: extractedBill.page_count ?? 1,
        fileHash: params.fileHash,
        storedFilename: params.storedFilename,
        predictedCategory: extractedBill.classification?.predicted_category ?? null,
      },
    });

    const scanJob = await tx.scanJob.create({
      data: {
        id: params.jobId,
        documentId: doc.id,
        userId,
        modelId: params.modelId,
        status: 'succeeded',
        ocrText,
        rawResultJson: params.result as object,
        processingSeconds: metrics.total_processing_seconds ?? null,
        peakRssMb: metrics.peak_rss_mb ?? null,
        completedAt: new Date(),
      },
    });

    const fieldRows: Array<{
      scanJobId: string;
      fieldKey: string;
      fieldValue: string | null;
      rawText: string | null;
      confidence: number | null;
      sourcePage: number;
      extractionMethod: string | null;
      needsVerification: boolean;
    }> = [];

    for (const group of [fieldEvidence.general ?? {}, fieldEvidence.financial ?? {}]) {
      for (const [k, ev] of Object.entries(group)) {
        const val = ev?.value;
        const conf = typeof ev?.confidence === 'number' ? ev.confidence : null;
        fieldRows.push({
          scanJobId: scanJob.id,
          fieldKey: k,
          fieldValue: val !== null && val !== undefined ? String(val) : null,
          rawText: ev?.raw_text ?? null,
          confidence: conf,
          sourcePage: ev?.source_page ?? 1,
          extractionMethod: ev?.extraction_method ?? null,
          needsVerification: val === null || val === undefined || (conf !== null && conf < 0.85),
        });
      }
    }

    if (fieldRows.length > 0) {
      await tx.extractedField.createMany({ data: fieldRows });
    }

    const items = extractedBill.items ?? [];
    if (items.length > 0) {
      await tx.billItem.createMany({
        data: items.map((it) => ({
          scanJobId: scanJob.id,
          pageNumber: it.page_number ?? 1,
          rowIndex: it.row,
          sl: it.sl ?? null,
          description: it.description ?? null,
          quantity: it.quantity ?? null,
          unitPrice: it.unit_price ?? null,
          lineTotal: it.line_total ?? null,
          mathValid: Boolean(it.math_valid),
        })),
      });
    }

    await tx.financialValidation.create({
      data: {
        scanJobId: scanJob.id,
        validationStatus: finVal.financial_validation_status ?? 'needs_review',
        subtotal: finVal.subtotal ?? null,
        discount: finVal.discount ?? null,
        tax: finVal.tax ?? null,
        additionalCharges: finVal.additional_charges ?? null,
        grandTotal: finVal.grand_total ?? null,
        sumOfLineTotals: finVal.sum_of_line_totals ?? null,
        sumMatchesSubtotal: Boolean(finVal.sum_matches_subtotal),
        grandTotalFormulaOk: Boolean(finVal.grand_total_formula_valid),
        discrepanciesJson: (finVal.discrepancies ?? []) as object,
      },
    });

    await tx.processingHistory.create({
      data: {
        scanJobId: scanJob.id,
        stage: 'completed',
        status: 'succeeded',
        message: 'Document processed and persisted.',
      },
    });
  });

  return true;
}

export async function listScanHistory(filters: {
  search?: string;
  category?: string;
  date?: string;
  userId?: string;
}) {
  const prisma = getPrisma();
  if (!prisma) {
    throw new Error('DATABASE_UNAVAILABLE');
  }
  const userId = filters.userId || DEFAULT_USER_ID;

  const where: Record<string, unknown> = { userId };
  if (filters.search) {
    where.document = {
      originalFilename: { contains: filters.search, mode: 'insensitive' },
    };
  }
  if (filters.category && filters.category !== 'all') {
    where.document = {
      ...(where.document as object),
      predictedCategory: filters.category,
    };
  }
  if (filters.date) {
    const start = new Date(`${filters.date}T00:00:00.000Z`);
    const end = new Date(`${filters.date}T23:59:59.999Z`);
    if (!Number.isNaN(start.getTime())) {
      where.createdAt = { gte: start, lte: end };
    }
  }

  return prisma.scanJob.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      document: {
        select: {
          id: true,
          originalFilename: true,
          mimeType: true,
          fileSizeBytes: true,
          pageCount: true,
          predictedCategory: true,
          actualCategory: true,
          uploadTimestamp: true,
        },
      },
      financialValidation: {
        select: {
          validationStatus: true,
          grandTotal: true,
        },
      },
    },
  });
}

export async function getScanHistoryById(scanJobId: string, userId = DEFAULT_USER_ID) {
  const prisma = getPrisma();
  if (!prisma) throw new Error('DATABASE_UNAVAILABLE');
  return prisma.scanJob.findFirst({
    where: { id: scanJobId, userId },
    include: {
      document: true,
      extractedFields: true,
      billItems: { orderBy: { rowIndex: 'asc' } },
      financialValidation: true,
    },
  });
}

export async function deleteScanHistoryById(scanJobId: string, userId = DEFAULT_USER_ID): Promise<boolean> {
  const prisma = getPrisma();
  if (!prisma) throw new Error('DATABASE_UNAVAILABLE');

  const job = await prisma.scanJob.findFirst({
    where: { id: scanJobId, userId },
    include: { document: true },
  });
  if (!job) return false;

  const storedPath = path.join(STORAGE_DOCUMENTS_DIR, path.basename(job.document.storedFilename));
  await prisma.scanJob.delete({ where: { id: job.id } });

  const remainingJobs = await prisma.scanJob.count({ where: { documentId: job.documentId } });
  if (remainingJobs === 0) {
    await prisma.document.delete({ where: { id: job.documentId } });
    if (fs.existsSync(storedPath)) {
      fs.unlinkSync(storedPath);
    }
  }
  return true;
}

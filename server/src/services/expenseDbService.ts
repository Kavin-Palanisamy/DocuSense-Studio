import { Prisma, type PrismaClient } from '@prisma/client';
import { getPrisma } from '../db/prisma.js';
import {
  deleteReceiptAttachmentFile,
  saveReceiptAttachmentFile,
} from './expenseStorageService.js';

function requirePrisma(): PrismaClient {
  const prisma = getPrisma();
  if (!prisma) {
    throw new Error('PostgreSQL database is not configured (DATABASE_URL missing).');
  }
  return prisma;
}

export interface CreateExpenseInput {
  id?: string;
  merchant: string;
  expenseDate: string;
  category: string;
  amountMinor: number;
  currency: string;
  invoiceNumber?: string | null;
  documentType?: string | null;
  classificationConfidence?: number | null;
  ocrConfidence?: number | null;
  reviewStatus: string;
  needsManualReview: boolean;
  financialValidationStatus?: string | null;
  discrepancies?: string[];
  extractedData?: Record<string, unknown> | null;
  file?: { buffer: Buffer; originalname: string } | null;
}

export function formatExpenseResponse(exp: {
  id: string;
  merchant: string;
  expenseDate: string;
  category: string;
  amountMinor: number;
  currency: string;
  invoiceNumber: string | null;
  documentType: string | null;
  classificationConfidence: number | null;
  ocrConfidence: number | null;
  reviewStatus: string;
  needsManualReview: boolean;
  financialValidationStatus: string | null;
  discrepanciesJson: unknown;
  extractedData: unknown;
  createdAt: Date;
  updatedAt: Date;
  attachments?: Array<{
    id: string;
    storedFileName: string;
    originalFileName: string;
    mimeType: string;
    sha256Hash: string;
    fileSizeBytes: number;
  }>;
}) {
  const att = exp.attachments?.[0] ?? null;
  return {
    id: exp.id,
    merchant: exp.merchant,
    expenseDate: exp.expenseDate,
    categoryId: exp.category,
    amountMinor: exp.amountMinor,
    currency: exp.currency,
    invoiceNumber: exp.invoiceNumber,
    documentType: exp.documentType ?? undefined,
    classificationConfidence: exp.classificationConfidence ?? undefined,
    ocrConfidence: exp.ocrConfidence,
    verificationStatus: exp.reviewStatus,
    needsManualReview: exp.needsManualReview,
    financialValidationStatus: exp.financialValidationStatus ?? undefined,
    discrepancies: Array.isArray(exp.discrepanciesJson) ? (exp.discrepanciesJson as string[]) : [],
    extractedDetails: (exp.extractedData as Record<string, unknown> | null) ?? undefined,
    imageHash: att?.sha256Hash ?? null,
    imageMimeType: att?.mimeType ?? null,
    originalFilename: att?.originalFileName ?? null,
    receiptUrl: att ? `/api/expenses/${exp.id}/receipt` : null,
    createdAt: exp.createdAt.toISOString(),
    updatedAt: exp.updatedAt.toISOString(),
  };
}

export async function listExpensesFromDb(
  userId: string,
  params: {
    search?: string;
    category?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';
    page?: number;
    limit?: number;
  }
) {
  const prisma = requirePrisma();
  const where: Prisma.ExpenseWhereInput = { userId };

  if (params.category && params.category !== 'all') {
    where.category = params.category;
  }
  if (params.startDate || params.endDate) {
    where.expenseDate = {
      ...(params.startDate ? { gte: params.startDate } : {}),
      ...(params.endDate ? { lte: params.endDate } : {}),
    };
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim();
    where.OR = [
      { merchant: { contains: q, mode: 'insensitive' } },
      { invoiceNumber: { contains: q, mode: 'insensitive' } },
    ];
  }

  const orderBy: Prisma.ExpenseOrderByWithRelationInput[] =
    params.sortBy === 'date_asc'
      ? [{ expenseDate: 'asc' }, { createdAt: 'asc' }]
      : params.sortBy === 'amount_desc'
      ? [{ amountMinor: 'desc' }, { expenseDate: 'desc' }]
      : params.sortBy === 'amount_asc'
      ? [{ amountMinor: 'asc' }, { expenseDate: 'desc' }]
      : [{ expenseDate: 'desc' }, { createdAt: 'desc' }];

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(200, Math.max(1, params.limit ?? 50));

  const [rows, totalCount] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
      include: { attachments: true },
    }),
    prisma.expense.count({ where }),
  ]);

  return {
    expenses: rows.map(formatExpenseResponse),
    totalCount,
    page,
    limit,
  };
}

export async function createExpenseInDb(userId: string, input: CreateExpenseInput, skipIfDuplicate = false) {
  const prisma = requirePrisma();

  let savedFile: ReturnType<typeof saveReceiptAttachmentFile> | null = null;
  if (input.file) {
    savedFile = saveReceiptAttachmentFile(input.file.buffer, input.file.originalname);
  }

  try {
    // Duplicate check scoped to authenticated owner
    let duplicateWarning: string | null = null;
    if (savedFile) {
      const existingByHash = await prisma.receiptAttachment.findFirst({
        where: { sha256Hash: savedFile.sha256Hash, expense: { userId } },
        include: { expense: { include: { attachments: true } } },
      });
      if (existingByHash) {
        if (skipIfDuplicate) {
          deleteReceiptAttachmentFile(savedFile.storedFileName);
          return { status: 'skipped_duplicate' as const, expense: formatExpenseResponse(existingByHash.expense), duplicateWarning: 'Duplicate SHA-256 receipt already exists.' };
        }
        duplicateWarning = `Duplicate receipt SHA-256 detected (matches ${existingByHash.expense.merchant} on ${existingByHash.expense.expenseDate}).`;
      }
    }

    const existingByFields = await prisma.expense.findFirst({
      where: {
        userId,
        merchant: { equals: input.merchant, mode: 'insensitive' },
        expenseDate: input.expenseDate,
        amountMinor: input.amountMinor,
      },
      include: { attachments: true },
    });
    if (existingByFields) {
      if (skipIfDuplicate) {
        if (savedFile) deleteReceiptAttachmentFile(savedFile.storedFileName);
        return { status: 'skipped_duplicate' as const, expense: formatExpenseResponse(existingByFields), duplicateWarning: 'Duplicate expense already exists.' };
      }
      if (!duplicateWarning) {
        duplicateWarning = `Possible repeated purchase (${existingByFields.merchant} on ${existingByFields.expenseDate}).`;
      }
    }

    // Prevent claiming another user's ID during import
    let safeId = input.id;
    if (safeId) {
      const existingId = await prisma.expense.findUnique({ where: { id: safeId }, select: { userId: true } });
      if (existingId && existingId.userId !== userId) {
        safeId = undefined;
      } else if (existingId && existingId.userId === userId && skipIfDuplicate) {
        const own = await prisma.expense.findFirst({ where: { id: safeId, userId }, include: { attachments: true } });
        if (own) {
          if (savedFile) deleteReceiptAttachmentFile(savedFile.storedFileName);
          return { status: 'skipped_duplicate' as const, expense: formatExpenseResponse(own), duplicateWarning: 'Expense already imported.' };
        }
      }
    }

    const created = await prisma.expense.create({
      data: {
        ...(safeId ? { id: safeId } : {}),
        userId,
        merchant: input.merchant,
        expenseDate: input.expenseDate,
        category: input.category,
        amountMinor: input.amountMinor,
        currency: input.currency,
        invoiceNumber: input.invoiceNumber ?? null,
        documentType: input.documentType ?? null,
        classificationConfidence: input.classificationConfidence ?? null,
        ocrConfidence: input.ocrConfidence ?? null,
        reviewStatus: input.reviewStatus,
        needsManualReview: input.needsManualReview,
        financialValidationStatus: input.financialValidationStatus ?? null,
        discrepanciesJson: (input.discrepancies ?? []) as Prisma.InputJsonValue,
        extractedData: (input.extractedData ?? undefined) as Prisma.InputJsonValue | undefined,
        ...(savedFile
          ? {
              attachments: {
                create: {
                  storedFileName: savedFile.storedFileName,
                  originalFileName: savedFile.originalFileName,
                  mimeType: savedFile.mimeType,
                  sha256Hash: savedFile.sha256Hash,
                  fileSizeBytes: savedFile.fileSizeBytes,
                },
              },
            }
          : {}),
      },
      include: { attachments: true },
    });

    return {
      status: 'created' as const,
      expense: formatExpenseResponse(created),
      duplicateWarning,
    };
  } catch (err) {
    if (savedFile) {
      deleteReceiptAttachmentFile(savedFile.storedFileName);
    }
    throw err;
  }
}

export async function getExpenseByIdFromDb(userId: string, id: string) {
  const prisma = requirePrisma();
  const row = await prisma.expense.findFirst({
    where: { id, userId },
    include: { attachments: true },
  });
  return row ? formatExpenseResponse(row) : null;
}

export async function getExpenseReceiptAttachment(userId: string, expenseId: string) {
  const prisma = requirePrisma();
  const row = await prisma.receiptAttachment.findFirst({
    where: { expenseId, expense: { userId } },
  });
  return row;
}

export async function updateExpenseInDb(
  userId: string,
  id: string,
  patch: {
    merchant?: string;
    amountMinor?: number;
    category?: string;
    expenseDate?: string;
    reviewStatus?: string;
  }
) {
  const prisma = requirePrisma();
  const existing = await prisma.expense.findFirst({ where: { id, userId } });
  if (!existing) return null;

  const updated = await prisma.expense.update({
    where: { id },
    data: {
      ...(patch.merchant !== undefined ? { merchant: patch.merchant } : {}),
      ...(patch.amountMinor !== undefined ? { amountMinor: patch.amountMinor } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.expenseDate !== undefined ? { expenseDate: patch.expenseDate } : {}),
      ...(patch.reviewStatus !== undefined ? { reviewStatus: patch.reviewStatus } : {}),
    },
    include: { attachments: true },
  });
  return formatExpenseResponse(updated);
}

export async function deleteExpenseInDb(userId: string, id: string): Promise<boolean> {
  const prisma = requirePrisma();
  const existing = await prisma.expense.findFirst({
    where: { id, userId },
    include: { attachments: true },
  });
  if (!existing) return false;

  await prisma.expense.delete({ where: { id } });
  for (const att of existing.attachments) {
    deleteReceiptAttachmentFile(att.storedFileName);
  }
  return true;
}

function getDateBounds(range: string): { start: string | null; end: string | null; days: number } {
  const now = new Date();
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  const end = toIso(now);
  if (range === 'all') return { start: null, end: null, days: 30 };
  if (range === 'month') {
    const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const days = Math.max(1, Math.floor((now.getTime() - startDate.getTime()) / 86_400_000) + 1);
    return { start: toIso(startDate), end, days };
  }
  const daysMap: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 };
  const days = daysMap[range] ?? 30;
  const startDate = new Date(now.getTime() - (days - 1) * 86_400_000);
  return { start: toIso(startDate), end, days };
}

export async function getExpenseSummaryFromDb(userId: string, range: string = 'month', search?: string) {
  const prisma = requirePrisma();
  const { start, end, days } = getDateBounds(range);
  const where: Prisma.ExpenseWhereInput = {
    userId,
    ...(start || end ? { expenseDate: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } } : {}),
    ...(search?.trim() ? { merchant: { contains: search.trim(), mode: 'insensitive' } } : {}),
  };

  const rows = await prisma.expense.findMany({ where });
  const totalSpentMinor = rows.reduce((s, r) => s + r.amountMinor, 0);
  const transactionCount = rows.length;
  const dailyAverageMinor = transactionCount > 0 ? Math.round(totalSpentMinor / days) : 0;
  const averageTransactionMinor = transactionCount > 0 ? Math.round(totalSpentMinor / transactionCount) : 0;

  const byCat = new Map<string, number>();
  for (const r of rows) {
    byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.amountMinor);
  }
  const topEntry = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])[0];

  return {
    range,
    totalSpentMinor,
    transactionCount,
    dailyAverageMinor,
    averageTransactionMinor,
    topCategory: topEntry
      ? {
          id: topEntry[0],
          amountMinor: topEntry[1],
          sharePct: totalSpentMinor > 0 ? Math.round((topEntry[1] / totalSpentMinor) * 100) : 0,
        }
      : null,
  };
}

export async function getExpenseAnalyticsFromDb(userId: string) {
  const prisma = requirePrisma();
  const rows = await prisma.expense.findMany({
    where: { userId },
    orderBy: { expenseDate: 'asc' },
  });

  const byMonth = new Map<string, number>();
  const byCategory = new Map<string, { amountMinor: number; count: number }>();
  let largest: (typeof rows)[number] | null = null;

  for (const r of rows) {
    const ym = r.expenseDate.slice(0, 7);
    byMonth.set(ym, (byMonth.get(ym) ?? 0) + r.amountMinor);
    const prev = byCategory.get(r.category) ?? { amountMinor: 0, count: 0 };
    byCategory.set(r.category, { amountMinor: prev.amountMinor + r.amountMinor, count: prev.count + 1 });
    if (!largest || r.amountMinor > largest.amountMinor) largest = r;
  }

  return {
    totalTransactions: rows.length,
    totalSpentMinor: rows.reduce((s, r) => s + r.amountMinor, 0),
    monthlyTrend: Array.from(byMonth.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
    categoryBreakdown: Array.from(byCategory.entries())
      .map(([categoryId, val]) => ({ categoryId, ...val }))
      .sort((a, b) => b.amountMinor - a.amountMinor),
    largestTransaction: largest
      ? { id: largest.id, merchant: largest.merchant, expenseDate: largest.expenseDate, amountMinor: largest.amountMinor, currency: largest.currency }
      : null,
  };
}

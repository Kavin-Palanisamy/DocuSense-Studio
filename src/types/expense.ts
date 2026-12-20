import type { AnalysisResult } from './document';

export type ExpenseStatus = 'verified' | 'needs_review' | 'manual';

export interface ExpenseCategory {
  id: string;
  name: string;
  color: string;
  icon: string;
  isDefault: boolean;
}

export interface ExpenseRecord {
  id: string;
  merchant: string;
  expenseDate: string; // YYYY-MM-DD
  categoryId: string;
  amountMinor: number; // Integer minor units (e.g. paise/cents)
  currency: string; // e.g. 'INR', 'USD'
  invoiceNumber?: string | null;
  documentType?: string;
  classificationConfidence?: number;
  ocrConfidence?: number | null;
  verificationStatus: ExpenseStatus;
  needsManualReview: boolean;
  financialValidationStatus?: 'passed' | 'needs_review';
  discrepancies?: string[];
  imageHash?: string | null;
  extractedDetails?: AnalysisResult;
  imageBlob?: Blob | null;
  imageMimeType?: string | null;
  originalFilename?: string | null;
  receiptUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DateRangePreset = '7d' | '30d' | '90d' | 'month' | 'all';

export interface SpendSettings {
  preferredCurrency: 'INR' | 'USD' | 'EUR' | 'GBP';
  monthlyBudgetMinor: number; // 0 = not configured
  alertThresholdPercent: number; // legacy primary threshold (e.g. 75)
  alertThresholds: number[]; // e.g. [75, 90, 100]
  dismissedBudgetAlertKey?: string | null;
  recurringDecisions?: Record<string, 'confirmed' | 'dismissed'>;
  merchantCategoryOverrides?: Record<string, string>;
  defaultDateRange: DateRangePreset;
  appearance: 'light' | 'dark';
}

export const DEFAULT_SPEND_SETTINGS: SpendSettings = {
  preferredCurrency: 'INR',
  monthlyBudgetMinor: 0,
  alertThresholdPercent: 75,
  alertThresholds: [75, 90, 100],
  dismissedBudgetAlertKey: null,
  recurringDecisions: {},
  merchantCategoryOverrides: {},
  defaultDateRange: 'month',
  appearance: 'light',
};

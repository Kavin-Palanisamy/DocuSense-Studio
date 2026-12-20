import type { AnalysisResult } from '../types/document';

const LOCALE_BY_CURRENCY: Record<string, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
};

export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromMinorUnits(amountMinor: number): number {
  return amountMinor / 100;
}

export function formatCurrency(amountMinor: number, currency: string = 'INR'): string {
  const code = currency || 'INR';
  const locale = LOCALE_BY_CURRENCY[code] ?? 'en-IN';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(fromMinorUnits(amountMinor));
  } catch {
    return `${code} ${fromMinorUnits(amountMinor).toFixed(2)}`;
  }
}

export interface DetectedTotalInfo {
  amount: number | null;
  amountMinor: number | null;
  currency: string;
  sourceField: string;
  isUncertain: boolean;
  confidence: number | null;
  validationIssues: string[];
}

function asFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.-]/g, '');
    const n = Number(cleaned);
    return cleaned !== '' && Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Extract the authoritative final total from OCR / category extraction results.
 * Never falls back to subtotal or tax as the final payable amount.
 */
export function extractDetectedTotalFromResult(
  result: AnalysisResult,
  defaultCurrency: string = 'INR'
): DetectedTotalInfo {
  const cat = result.categoryExtraction;
  const docType = cat?.extractorCategory ?? result.classification?.documentType ?? 'unknown_document';
  const extractedBill = (result.rawJson?.extractedBill ?? {}) as {
    financial?: Record<string, unknown>;
  };

  let amount: number | null = null;
  let sourceField = 'none';
  let confidence: number | null = null;

  if (cat) {
    const fields = cat.fields ?? {};
    const evidence = cat.evidence ?? {};
    if (docType === 'electricity_bill') {
      amount = asFiniteNumber(fields.amount_payable);
      sourceField = 'amount_payable';
      confidence = evidence.amount_payable?.confidence ?? null;
    } else if (
      docType === 'medical_bill' ||
      docType === 'restaurant_receipt' ||
      docType === 'supermarket_receipt'
    ) {
      amount = asFiniteNumber(fields.total_amount);
      sourceField = 'total_amount';
      confidence = evidence.total_amount?.confidence ?? null;
    } else {
      amount = asFiniteNumber(fields.grand_total);
      sourceField = 'grand_total';
      confidence = evidence.grand_total?.confidence ?? null;
    }
  }

  if (amount === null && extractedBill.financial) {
    const gt = asFiniteNumber(extractedBill.financial.grand_total);
    if (gt !== null) {
      amount = gt;
      sourceField = 'financial.grand_total';
    }
  }

  const rawCurrency =
    (cat?.fields?.currency as string | undefined) ??
    (extractedBill.financial?.currency as string | undefined) ??
    defaultCurrency;
  const currency = typeof rawCurrency === 'string' && rawCurrency.trim() ? rawCurrency.trim().toUpperCase() : defaultCurrency;

  const validationIssues: string[] = [];
  if (result.financialValidation?.status === 'needs_review') {
    validationIssues.push(...(result.financialValidation.discrepancies ?? ['Financial validation flagged discrepancies.']));
  }
  if (cat?.validation?.status === 'needs_review') {
    for (const d of cat.validation.discrepancies ?? []) {
      if (!validationIssues.includes(d)) validationIssues.push(d);
    }
  }

  const isUncertain =
    amount === null ||
    amount <= 0 ||
    validationIssues.length > 0 ||
    Boolean(result.classification?.needsManualReview) ||
    (typeof confidence === 'number' && confidence < 0.85);

  return {
    amount,
    amountMinor: amount !== null ? toMinorUnits(amount) : null,
    currency,
    sourceField,
    isUncertain,
    confidence,
    validationIssues,
  };
}

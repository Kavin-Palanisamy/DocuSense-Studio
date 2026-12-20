import { getCsrfToken, notifyUnauthorized } from './authApi';
import type {
  AnalysisResult,
  AnalyzerId,
  CategoryExtractionData,
  CategoryFieldEvidence,
  CategoryLineItem,
  DocumentClassificationSummary,
  ExtractedField,
  ExtractedTable,
  FinancialValidationSummary,
} from '../types/document';

export interface HealthResponse {
  ok: boolean;
  engine?: string;
  pythonAvailable?: boolean;
  databaseConnected?: boolean;
  azureConfigured: boolean;
}

export async function checkHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json();
}

export async function submitDocumentAnalysis(
  file: File,
  modelId: AnalyzerId
): Promise<{ jobId: string; status: string; modelId: string }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('modelId', modelId);

  const res = await fetch('/api/analyze', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-CSRF-Token': getCsrfToken() },
    body: formData,
  });

  if (res.status === 401) notifyUnauthorized();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Upload failed (${res.status})`);
  }

  return data;
}

export async function pollDocumentAnalysis(jobId: string): Promise<{
  jobId: string;
  modelId: string;
  status: 'running' | 'succeeded' | 'failed';
  retryAfterSeconds?: number;
  result?: Record<string, unknown>;
  error?: string;
}> {
  const res = await fetch(`/api/analyze/${encodeURIComponent(jobId)}`, {
    credentials: 'include',
  });
  if (res.status === 401) notifyUnauthorized();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Polling failed (${res.status})`);
  }
  return data;
}

export function mapLocalResultToAnalysisResult(
  modelId: AnalyzerId,
  rawResponse: Record<string, unknown>
): AnalysisResult {
  const ocrResults = (rawResponse.ocrResults ?? {}) as {
    page_count?: number;
    lines?: Array<{ page_number?: number; text: string }>;
  };
  let content: string | undefined;
  if (Array.isArray(ocrResults.lines)) {
    const multiPage = (ocrResults.page_count ?? 1) > 1;
    if (!multiPage) {
      content = ocrResults.lines.map((l) => l.text).join('\n');
    } else {
      const parts: string[] = [];
      let lastPage = -1;
      for (const l of ocrResults.lines) {
        const p = l.page_number ?? 1;
        if (p !== lastPage) {
          parts.push(`--- Page ${p} ---`);
          lastPage = p;
        }
        parts.push(l.text);
      }
      content = parts.join('\n');
    }
  }

  const extractedBill = (rawResponse.extractedBill ?? {}) as {
    classification?: {
      document_type?: string;
      predicted_category?: string;
      classification_confidence?: number;
      needs_manual_review?: boolean;
      uncertain?: boolean;
      uncertainty_reason?: string | null;
      supporting_evidence?: {
        matched_keywords?: string[];
        matched_labels?: string[];
        structural_signals?: string[];
        score?: number;
      };
    };
    general?: Record<string, unknown>;
    financial?: Record<string, unknown>;
    items?: CategoryLineItem[];
    category_extraction?: {
      extractor_category?: string;
      fields?: Record<string, unknown>;
      items?: CategoryLineItem[];
      validation?: {
        status?: 'passed' | 'needs_review';
        checks?: Record<string, unknown>;
        discrepancies?: string[];
      };
    };
  };

  const fieldEvidence = (rawResponse.fieldEvidence ?? {}) as {
    general?: Record<string, { value?: unknown; confidence?: number | null }>;
    financial?: Record<string, { value?: unknown; confidence?: number | null }>;
    category_evidence?: Record<string, Record<string, unknown>>;
  };

  const rawClf = extractedBill.classification;
  const classification: DocumentClassificationSummary | undefined = rawClf
    ? {
        documentType: String(rawClf.document_type ?? rawClf.predicted_category ?? 'unknown_document'),
        classificationConfidence:
          typeof rawClf.classification_confidence === 'number' ? rawClf.classification_confidence : 0,
        needsManualReview: Boolean(rawClf.needs_manual_review ?? rawClf.uncertain),
        uncertaintyReason: rawClf.uncertainty_reason ?? null,
        supportingEvidence: rawClf.supporting_evidence,
      }
    : undefined;

  const rawCatExt = (rawResponse.categoryExtraction ??
    (extractedBill.category_extraction
      ? {
          ...extractedBill.category_extraction,
          evidence: fieldEvidence.category_evidence ?? {},
        }
      : null)) as {
    extractor_category?: string;
    fields?: Record<string, unknown>;
    items?: CategoryLineItem[];
    evidence?: Record<string, Record<string, unknown>>;
    validation?: {
      status?: 'passed' | 'needs_review';
      checks?: Record<string, unknown>;
      discrepancies?: string[];
    };
  } | null;

  let categoryExtraction: CategoryExtractionData | undefined;
  if (rawCatExt && rawCatExt.extractor_category) {
    const mappedEvidence: Record<string, CategoryFieldEvidence> = {};
    for (const [k, ev] of Object.entries(rawCatExt.evidence ?? {})) {
      mappedEvidence[k] = {
        value: ev.value ?? null,
        rawText: typeof ev.raw_text === 'string' ? ev.raw_text : null,
        confidence: typeof ev.confidence === 'number' ? ev.confidence : null,
        bbox: Array.isArray(ev.bbox) ? (ev.bbox as number[][]) : null,
        sourceRegion: typeof ev.source_region === 'string' ? ev.source_region : null,
        extractionMethod: typeof ev.extraction_method === 'string' ? ev.extraction_method : 'none',
        validationStatus: typeof ev.validation_status === 'string' ? ev.validation_status : 'not_present',
        needsManualReview: Boolean(ev.needs_manual_review),
      };
    }
    categoryExtraction = {
      extractorCategory: rawCatExt.extractor_category,
      fields: rawCatExt.fields ?? {},
      items: Array.isArray(rawCatExt.items) ? rawCatExt.items : [],
      evidence: mappedEvidence,
      validation: {
        status: rawCatExt.validation?.status === 'passed' ? 'passed' : 'needs_review',
        checks: rawCatExt.validation?.checks ?? {},
        discrepancies: Array.isArray(rawCatExt.validation?.discrepancies)
          ? rawCatExt.validation.discrepancies
          : [],
      },
    };
  }

  const fields: ExtractedField[] = [];
  if (extractedBill.classification?.predicted_category) {
    fields.push({
      key: 'predicted_category',
      value: String(extractedBill.classification.predicted_category),
      confidence: 1,
      pageNumber: 1,
      source: 'rule_based_classifier',
      needsReview: Boolean(extractedBill.classification.uncertain),
    });
  }

  for (const [groupName, groupObj] of [
    ['general', extractedBill.general ?? {}],
    ['financial', extractedBill.financial ?? {}],
  ] as const) {
    const evGroup = fieldEvidence[groupName] ?? {};
    for (const [k, v] of Object.entries(groupObj)) {
      const conf = evGroup[k]?.confidence;
      fields.push({
        key: k,
        value: v !== null && v !== undefined ? String(v) : 'Unavailable',
        confidence: typeof conf === 'number' ? conf : 0,
        pageNumber: 1,
        source: 'PP-StructureV3 + Dynamic Geometry',
        needsReview: v === null || v === undefined || (typeof conf === 'number' && conf < 0.85),
      });
    }
  }

  const tables: ExtractedTable[] = [];
  const items = extractedBill.items ?? [];
  if (items.length > 0) {
    const headers = ['Page', 'SL', 'Description', 'Qty', 'Unit Price', 'Line Total', 'Math Valid'];
    const cells: ExtractedTable['cells'] = headers.map((h, cIdx) => ({
      rowIndex: 0,
      columnIndex: cIdx,
      content: h,
      kind: 'columnHeader',
    }));

    items.forEach((item, idx) => {
      const rIdx = idx + 1;
      const vals = [
        String((item as { page_number?: number }).page_number ?? 1),
        item.sl ?? '—',
        item.description ?? 'Unavailable',
        item.quantity !== null ? String(item.quantity) : 'Unavailable',
        item.unit_price !== null ? String(item.unit_price) : 'Unavailable',
        item.line_total !== null ? String(item.line_total) : 'Unavailable',
        item.math_valid ? 'Valid' : 'Check',
      ];
      vals.forEach((val, cIdx) => {
        cells.push({ rowIndex: rIdx, columnIndex: cIdx, content: val, kind: 'content' });
      });
    });

    tables.push({
      tableIndex: 0,
      rowCount: items.length + 1,
      columnCount: headers.length,
      pageNumber: 1,
      cells,
    });
  }

  const rawFinVal = (rawResponse.financialValidation ?? {}) as Record<string, unknown>;
  const financialValidation: FinancialValidationSummary | undefined =
    typeof rawFinVal.sum_matches_subtotal === 'boolean'
      ? {
          status: rawFinVal.financial_validation_status === 'passed' ? 'passed' : 'needs_review',
          lineItemsValid: Array.isArray(rawFinVal.line_items_valid)
            ? (rawFinVal.line_items_valid as boolean[])
            : [],
          sumOfLineTotals:
            typeof rawFinVal.sum_of_line_totals === 'number' ? rawFinVal.sum_of_line_totals : null,
          subtotal: typeof rawFinVal.subtotal === 'number' ? rawFinVal.subtotal : null,
          grandTotal: typeof rawFinVal.grand_total === 'number' ? rawFinVal.grand_total : null,
          differenceTotalMinusLineSum:
            typeof rawFinVal.difference_total_minus_line_sum === 'number'
              ? rawFinVal.difference_total_minus_line_sum
              : null,
          sumMatchesSubtotal: Boolean(rawFinVal.sum_matches_subtotal),
          grandTotalFormulaValid: Boolean(rawFinVal.grand_total_formula_valid),
          discrepancies: Array.isArray(rawFinVal.discrepancies)
            ? (rawFinVal.discrepancies as string[])
            : [],
        }
      : undefined;

  return {
    status: 'succeeded',
    modelId,
    content,
    fields,
    tables,
    financialValidation,
    classification,
    categoryExtraction,
    processingMetrics: (rawResponse.processingMetrics ?? undefined) as Record<string, unknown> | undefined,
    rawJson: rawResponse,
  };
}

export interface ScanHistoryItem {
  id: string;
  modelId: string;
  status: string;
  processingSeconds: number | null;
  createdAt: string;
  document: {
    id: string;
    originalFilename: string;
    mimeType: string;
    fileSizeBytes: number;
    pageCount: number;
    predictedCategory: string | null;
    actualCategory: string | null;
    uploadTimestamp: string;
  };
  financialValidation: {
    validationStatus: string;
    grandTotal: number | null;
  } | null;
}

export async function fetchScanHistory(params: {
  search?: string;
  category?: string;
  date?: string;
}): Promise<ScanHistoryItem[]> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.date) qs.set('date', params.date);

  const res = await fetch(`/api/history?${qs.toString()}`, { credentials: 'include' });
  if (res.status === 401) notifyUnauthorized();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to load scan history (${res.status})`);
  }
  return data.scans ?? [];
}

export async function fetchScanHistoryById(id: string): Promise<{
  id: string;
  modelId: string;
  rawResultJson: Record<string, unknown> | null;
  document: { originalFilename: string; mimeType: string; pageCount: number };
}> {
  const res = await fetch(`/api/history/${encodeURIComponent(id)}`, { credentials: 'include' });
  if (res.status === 401) notifyUnauthorized();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to load scan (${res.status})`);
  }
  return data.scan;
}

export async function deleteScanHistoryById(id: string): Promise<void> {
  const res = await fetch(`/api/history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'X-CSRF-Token': getCsrfToken() },
  });
  if (res.status === 401) notifyUnauthorized();
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Failed to delete scan (${res.status})`);
  }
}

import type {
  AnalysisResult,
  AnalyzerId,
  ExtractedField,
  ExtractedTable,
  FinancialValidationSummary,
} from '../types/document';

export interface HealthResponse {
  ok: boolean;
  engine?: string;
  pythonAvailable?: boolean;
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
    body: formData,
  });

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
  const res = await fetch(`/api/analyze/${encodeURIComponent(jobId)}`);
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
    classification?: { predicted_category?: string; uncertain?: boolean };
    general?: Record<string, unknown>;
    financial?: Record<string, unknown>;
    items?: Array<{
      row: number;
      sl: string | null;
      description: string | null;
      quantity: number | null;
      unit_price: number | null;
      line_total: number | null;
      math_valid: boolean;
    }>;
  };

  const fieldEvidence = (rawResponse.fieldEvidence ?? {}) as {
    general?: Record<string, { value?: unknown; confidence?: number | null }>;
    financial?: Record<string, { value?: unknown; confidence?: number | null }>;
  };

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

  const res = await fetch(`/api/history?${qs.toString()}`);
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
  const res = await fetch(`/api/history/${encodeURIComponent(id)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Failed to load scan (${res.status})`);
  }
  return data.scan;
}

export async function deleteScanHistoryById(id: string): Promise<void> {
  const res = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Failed to delete scan (${res.status})`);
  }
}

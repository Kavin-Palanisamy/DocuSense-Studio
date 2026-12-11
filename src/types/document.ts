export type AnalyzerCategory =
  | 'Content extraction'
  | 'Procurement'
  | 'US tax'
  | 'Identity & personal record'
  | 'US mortgage'
  | 'Image, audio & video'
  | 'Custom';

export type AnalyzerId =
  | 'prebuilt-read'
  | 'prebuilt-layout'
  | 'prebuilt-document'
  | 'prebuilt-invoice'
  | 'prebuilt-receipt'
  | 'prebuilt-idDocument'
  | 'prebuilt-tax.us.w2'
  | 'prebuilt-mortgage.us.1003'
  | 'custom-extraction'
  | 'custom-classification';

export interface AnalyzerDefinition {
  id: AnalyzerId;
  name: string;
  category: AnalyzerCategory;
  description: string;
  supportedFormats: string[];
  capabilities: string[];
  isCustom?: boolean;
  requiresVerification?: boolean;
}

export interface ExtractedField {
  key: string;
  value: string;
  confidence: number;
  pageNumber: number;
  source?: string;
  needsReview?: boolean;
}

export interface ExtractedTable {
  tableIndex: number;
  rowCount: number;
  columnCount: number;
  pageNumber: number;
  cells: Array<{
    rowIndex: number;
    columnIndex: number;
    content: string;
    kind?: 'columnHeader' | 'rowHeader' | 'content';
  }>;
}

export interface FinancialValidationSummary {
  status?: 'passed' | 'needs_review';
  lineItemsValid: boolean[];
  sumOfLineTotals: number | null;
  subtotal: number | null;
  grandTotal: number | null;
  differenceTotalMinusLineSum?: number | null;
  sumMatchesSubtotal: boolean;
  grandTotalFormulaValid: boolean;
  discrepancies?: string[];
}

export interface AnalysisResult {
  status: 'idle' | 'analyzing' | 'unconnected' | 'succeeded' | 'failed';
  modelId: AnalyzerId;
  content?: string;
  fields?: ExtractedField[];
  tables?: ExtractedTable[];
  financialValidation?: FinancialValidationSummary;
  processingMetrics?: Record<string, unknown>;
  rawJson?: Record<string, unknown>;
  errorMessage?: string;
}

export interface UploadedDocument {
  file: File;
  name: string;
  size: number;
  type: string;
  previewUrl: string;
  isPdf: boolean;
  isImage: boolean;
}

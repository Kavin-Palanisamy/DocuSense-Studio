import type { AnalyzerCategory, AnalyzerDefinition } from '../types/document';

export const PREBUILT_CATEGORY_TABS: AnalyzerCategory[] = [
  'Content extraction',
  'Procurement',
  'US tax',
  'Identity & personal record',
  'US mortgage',
  'Image, audio & video',
];

export const ANALYZERS: AnalyzerDefinition[] = [
  {
    id: 'prebuilt-read',
    name: 'Read (OCR)',
    category: 'Content extraction',
    description:
      'Extract printed and handwritten text, lines, words, and language detection from documents and images.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF', 'BMP'],
    capabilities: ['Text extraction', 'Handwriting', 'Language detection'],
  },
  {
    id: 'prebuilt-layout',
    name: 'Layout',
    category: 'Content extraction',
    description:
      'Extract text, tables, selection marks, paragraphs, and document structure with reading order.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF', 'DOCX', 'XLSX', 'PPTX'],
    capabilities: ['Tables', 'Selection marks', 'Paragraphs', 'Structure'],
  },
  {
    id: 'prebuilt-document',
    name: 'General Document',
    category: 'Content extraction',
    description:
      'Extract key-value pairs, entities, tables, and text from general documents without custom training.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF'],
    capabilities: ['Key-value pairs', 'Tables', 'Text', 'Entities'],
  },
  {
    id: 'prebuilt-invoice',
    name: 'Invoice',
    category: 'Procurement',
    description:
      'Extract vendor details, customer info, invoice IDs, dates, line items, and totals from invoices.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF'],
    capabilities: ['Vendor & Customer', 'Line items', 'Totals & Taxes'],
  },
  {
    id: 'prebuilt-receipt',
    name: 'Receipt',
    category: 'Procurement',
    description:
      'Extract merchant name, phone, transaction date/time, items, subtotal, tax, and total from receipts.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF'],
    capabilities: ['Merchant info', 'Line items', 'Tip & Tax'],
  },
  {
    id: 'prebuilt-tax.us.w2',
    name: 'US Tax W-2',
    category: 'US tax',
    description:
      'Extract employer, employee, wages, and tax withholding fields from US W-2 tax forms.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF'],
    capabilities: ['W-2 boxes', 'SSN/EIN', 'Withholdings'],
  },
  {
    id: 'prebuilt-idDocument',
    name: 'ID Document',
    category: 'Identity & personal record',
    description:
      'Extract identity fields from passports, driver licenses, and national ID cards.',
    supportedFormats: ['JPEG', 'PNG', 'PDF', 'TIFF'],
    capabilities: ['Name & DOB', 'Document number', 'Expiration'],
  },
  {
    id: 'prebuilt-mortgage.us.1003',
    name: 'US Mortgage 1003',
    category: 'US mortgage',
    description:
      'Extract borrower, property, and loan details from Uniform Residential Loan Applications.',
    supportedFormats: ['PDF', 'JPEG', 'PNG'],
    capabilities: ['Borrower info', 'Loan terms', 'Property details'],
    requiresVerification: true,
  },
  {
    id: 'custom-extraction',
    name: 'Custom Schema Extraction',
    category: 'Custom',
    description:
      'Define a custom schema to extract domain-specific fields and tables tailored to your documents.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF'],
    capabilities: ['Custom fields', 'Neural/Template models'],
    isCustom: true,
    requiresVerification: true,
  },
  {
    id: 'custom-classification',
    name: 'Document Classification',
    category: 'Custom',
    description:
      'Classify documents into custom categories and split multi-document files automatically.',
    supportedFormats: ['PDF', 'JPEG', 'PNG', 'TIFF'],
    capabilities: ['Document splitting', 'Category routing'],
    isCustom: true,
    requiresVerification: true,
  },
];

export const ACCEPTED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/tiff',
  'image/bmp',
];

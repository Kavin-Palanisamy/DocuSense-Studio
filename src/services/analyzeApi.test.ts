import assert from 'node:assert/strict';
import test from 'node:test';
import { mapLocalResultToAnalysisResult } from './analyzeApi.ts';
import {
  CATEGORY_FIELD_SCHEMAS,
  formatCategoryLabel,
  getCategoryFieldDescriptors,
  resolveFieldStatus,
} from '../components/Analysis/DocumentDetailsView.tsx';

test('SYNTHETIC: maps all 5 supported categories, evidence, and validation', () => {
  const categories = [
    { type: 'general_invoice', fields: { invoice_number: 'INV-1', grand_total: 220 } },
    { type: 'medical_bill', fields: { hospital_or_clinic_name: 'City Hospital', total_amount: 2500 } },
    { type: 'restaurant_receipt', fields: { restaurant_name: 'Spice Cafe', total_amount: 346 } },
    { type: 'supermarket_receipt', fields: { store_name: 'FreshMart', total_amount: 115 } },
    { type: 'electricity_bill', fields: { electricity_provider: 'State Power', amount_payable: 1470 } },
  ];

  for (const c of categories) {
    const mapped = mapLocalResultToAnalysisResult('prebuilt-document', {
      extractedBill: {
        classification: {
          document_type: c.type,
          classification_confidence: 0.92,
          needs_manual_review: false,
        },
      },
      categoryExtraction: {
        extractor_category: c.type,
        fields: c.fields,
        items: [],
        evidence: {
          [Object.keys(c.fields)[0]]: {
            value: Object.values(c.fields)[0],
            raw_text: String(Object.values(c.fields)[0]),
            confidence: 0.96,
            bbox: [[10, 10], [100, 10], [100, 30], [10, 30]],
            source_region: 'header',
            extraction_method: 'layout_header_top_line',
            validation_status: 'extracted',
            needs_manual_review: false,
          },
        },
        validation: { status: 'passed', checks: {}, discrepancies: [] },
      },
    });

    assert.equal(mapped.classification?.documentType, c.type);
    assert.equal(mapped.classification?.classificationConfidence, 0.92);
    assert.equal(mapped.classification?.needsManualReview, false);
    assert.equal(mapped.categoryExtraction?.extractorCategory, c.type);
    assert.ok(CATEGORY_FIELD_SCHEMAS[c.type].length >= 5);
    assert.equal(formatCategoryLabel(c.type).toLowerCase(), c.type.replace('_', ' '));
  }
});

test('SYNTHETIC: handles unknown_document, missing/null fields, and evidence status', () => {
  const mapped = mapLocalResultToAnalysisResult('prebuilt-document', {
    ocrResults: { page_count: 1, lines: [{ page_number: 1, text: 'Internal Memo' }] },
    extractedBill: {
      classification: {
        document_type: 'unknown_document',
        classification_confidence: 0.12,
        needs_manual_review: true,
        uncertainty_reason: 'no_matching_document_evidence',
      },
    },
    categoryExtraction: {
      extractor_category: 'unknown_document',
      fields: { business_name: null, grand_total: 100 },
      items: [],
      evidence: {
        business_name: {
          value: null,
          raw_text: null,
          confidence: null,
          bbox: null,
          source_region: null,
          extraction_method: 'none',
          validation_status: 'not_present',
          needs_manual_review: false,
        },
        grand_total: {
          value: 100,
          raw_text: '100',
          confidence: 0.72,
          bbox: [[1, 2], [3, 2], [3, 4], [1, 4]],
          source_region: 'financial_summary',
          extraction_method: 'geometry_right_neighbor',
          validation_status: 'extracted',
          needs_manual_review: true,
        },
      },
      validation: { status: 'needs_review', checks: {}, discrepancies: ['Manual review required'] },
    },
  });

  assert.equal(mapped.classification?.documentType, 'unknown_document');
  assert.equal(mapped.classification?.needsManualReview, true);
  assert.equal(
    resolveFieldStatus(null, mapped.categoryExtraction?.evidence.business_name),
    'Not Detected',
  );
  assert.equal(
    resolveFieldStatus(100, mapped.categoryExtraction?.evidence.grand_total),
    'Review',
  );
  assert.equal(
    getCategoryFieldDescriptors('unknown_document', mapped.categoryExtraction!.fields).length,
    2,
  );
});

test('SYNTHETIC: preserves multi-page PDF OCR content and item page numbers', () => {
  const mapped = mapLocalResultToAnalysisResult('prebuilt-invoice', {
    ocrResults: {
      page_count: 2,
      lines: [
        { page_number: 1, text: 'Vendor Page 1' },
        { page_number: 2, text: 'Item Page 2' },
      ],
    },
    extractedBill: {
      classification: { document_type: 'general_invoice', classification_confidence: 0.9, needs_manual_review: false },
      items: [
        { page_number: 1, row: 1, sl: '1', description: 'Item A', quantity: 1, unit_price: 50, line_total: 50, math_valid: true },
        { page_number: 2, row: 2, sl: '2', description: 'Item B', quantity: 2, unit_price: 25, line_total: 50, math_valid: true },
      ],
    },
    categoryExtraction: {
      extractor_category: 'general_invoice',
      fields: { grand_total: 100 },
      items: [
        { page_number: 1, row: 1, description: 'Item A', quantity: 1, unit_price: 50, line_total: 50, math_valid: true },
        { page_number: 2, row: 2, description: 'Item B', quantity: 2, unit_price: 25, line_total: 50, math_valid: true },
      ],
      evidence: {},
      validation: { status: 'passed', checks: {}, discrepancies: [] },
    },
  });

  assert.ok(mapped.content?.includes('--- Page 1 ---'));
  assert.ok(mapped.content?.includes('--- Page 2 ---'));
  assert.equal(mapped.categoryExtraction?.items.length, 2);
  assert.equal(mapped.categoryExtraction?.items[1].page_number, 2);
});

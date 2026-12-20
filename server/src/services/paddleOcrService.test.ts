import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assembleLocalResultPayload } from './paddleOcrService.js';

test('assembleLocalResultPayload reads category_extraction.json and related artifacts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddle-run-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'extracted_bill.json'),
      JSON.stringify({
        classification: {
          document_type: 'medical_bill',
          classification_confidence: 0.91,
          needs_manual_review: false,
        },
      }),
    );
    fs.writeFileSync(
      path.join(tmpDir, 'category_extraction.json'),
      JSON.stringify({
        extractor_category: 'medical_bill',
        fields: { hospital_or_clinic_name: 'SYNTHETIC Care Hospital', total_amount: 2500 },
        items: [],
        evidence: {
          total_amount: {
            value: 2500,
            raw_text: 'Total: 2500',
            confidence: 0.98,
            bbox: [[10, 20], [80, 20], [80, 40], [10, 40]],
            source_region: 'financial_summary',
          },
        },
        validation: { status: 'passed', checks: {}, discrepancies: [] },
      }),
    );

    const payload = assembleLocalResultPayload(tmpDir, 'prebuilt-invoice');
    assert.equal(payload.engine, 'paddleocr-local-optimized');
    assert.equal(payload.modelId, 'prebuilt-invoice');
    assert.ok(payload.categoryExtraction);
    const ce = payload.categoryExtraction as { extractor_category: string; fields: Record<string, unknown> };
    assert.equal(ce.extractor_category, 'medical_bill');
    assert.equal(ce.fields.hospital_or_clinic_name, 'SYNTHETIC Care Hospital');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

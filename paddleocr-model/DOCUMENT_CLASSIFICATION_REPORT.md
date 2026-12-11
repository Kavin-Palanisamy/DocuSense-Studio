# Document Classification Report — PaddleOCR Document Intelligence

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model`  
**Module:** `document_classifier.py`  
**Integrated Pipeline:** `run_document_intelligence_optimized.py`  
**OCR Model Weights:** Unchanged (`PP-OCRv6_small_det`, `PP-OCRv6_small_rec`, `PP-DocLayout_plus-L`)

---

## 1. Architecture & Modularity

- Created `document_classifier.py` with an abstract `BaseDocumentClassifier` interface and an initial `RuleBasedDocumentClassifier` implementation, plus `classify_document_v2(...)`.
- Because `BaseDocumentClassifier.classify(...)` defines a fixed input/output contract, a trained ML/NLP classifier can replace `RuleBasedDocumentClassifier` without changing `run_document_intelligence_optimized.py` or downstream consumers.
- **No ML model was trained** in this phase because:
  1. Only one verified English document (`bills.jpeg`) is currently in the regression dataset, so training a supervised classifier without real multi-category labeled documents would overfit or require synthetic data.
  2. Weighted keyword, label, and structural signals provide transparent, zero-training classification with explicit `supporting_evidence` and `alternative_predictions`.

---

## 2. Supported Document Types & Signals

Supported `document_type` values:
1. `general_invoice`
2. `medical_bill`
3. `restaurant_receipt`
4. `supermarket_receipt`
5. `electricity_bill`
6. `unknown_document`

**Coordinate-Free Signals Used:**
- **OCR Text & Keywords:** Word-boundary regexes split into strong (`+2.5`) and weak (`+1.0`) domain indicators per category.
- **Extracted Labels:** Presence of `general_fields` and `financial_fields` (`bill_number`, `bill_date`, `customer_name`, `subtotal`, `tax`, `grand_total`, `currency`).
- **Structural Characteristics:**
  - Itemized multi-column table present (`rows >= 1` and `columns >= 3`) → `+0.5` for itemized billing categories.
  - Invoice header structure (`customer_name` + `bill_number` + invoice keywords) → `+0.5` for `general_invoice`.
  - Utility statement without an itemized table + electricity keywords → `+0.5` for `electricity_bill`.

---

## 3. Confidence Scoring, Thresholds & Uncertainty Handling

- **Confidence formula:** `0.65 * min(1.0, best_score / 8.0) + 0.35 * ((best_score - second_score) / best_score)` (or `0.0` if `best_score == 0`).
- **Thresholds:**
  - `DEFAULT_CONFIDENCE_THRESHOLD = 0.45`
  - `DEFAULT_AMBIGUITY_MARGIN = 0.15`
- **Fallback behavior:**
  - Returns `document_type = "unknown_document"` and `needs_manual_review = True` if:
    - No domain evidence matches (`no_matching_document_evidence`),
    - Top two candidates are tied or within the `0.15` relative margin (`ambiguous_top_candidates`), or
    - Computed confidence is below `0.45` (`confidence_below_threshold`).
- **Output Schema:** Returns `document_type`, `predicted_category` (backward-compatible alias), `classification_confidence`, `confidence_threshold`, `needs_manual_review`, `uncertainty_reason`, `classification_method`, `supporting_evidence` (`matched_keywords`, `matched_labels`, `structural_signals`, `score`), and `alternative_predictions`.

---

## 4. Pipeline Integration & `bills.jpeg` Verification

Integrated `classify_document_v2` into `run_document_intelligence_optimized.py` and ran:
```powershell
.\.venv\Scripts\python.exe run_document_intelligence_optimized.py --input data/real_bills/medical/bills.jpeg
```
- **Output (`outputs/unified_optimized/bills_20261211_221346_0303e4ec/extracted_bill.json`):**
  - `document_type`: `"general_invoice"`
  - `classification_confidence`: `0.9625`
  - `needs_manual_review`: `false`
  - `supporting_evidence`: 7 matched keywords (`"invoice to"`, `"terms & conditions"`, `"payment info"`, `"a/c name"`, `"invoice"`, `"sub total"`, `"qty"`), 8 matched labels, 2 structural signals (`"itemized_table_present"`, `"invoice_header_labels_present"`), `score: 14.0`
  - `alternative_predictions`: `[{"document_type": "supermarket_receipt", "confidence": 0.1219, "score": 1.5}]`
  - All existing invoice fields (`Brand Name`, `52148`, `01 / 02 / 2020`, `Dwyane Clark`, `subtotal=220.0`, `tax=0.0`, `grand_total=220.0`, `currency="USD"`, `4/4` items) preserved.

---

## 5. Unit & Regression Test Results

Created `test_document_classifier.py` (9 unit tests covering all 5 document categories, `unknown_document`, ambiguous documents, low-confidence fallback, and the pluggable `BaseDocumentClassifier` interface) and ran the full regression suite:

```powershell
.\.venv\Scripts\python.exe -m unittest test_evaluation_metrics.py test_dynamic_pipeline.py test_unified_pipeline.py test_optimized_pipeline.py test_field_extraction_v2.py test_pdf_support.py test_gt_annotation_tool.py test_document_understanding_audit.py test_document_classifier.py -v
```

- **Result:** `Ran 49 tests in 130.576s` — **OK** (0 failures, 0 errors, 0 skipped).
- **Note on Accuracy:** Multi-category real-world classification accuracy is not claimed here because unseen genuine English documents across all 5 categories are not yet populated and verified in `data/independent_bills/`.

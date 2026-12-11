# Document Understanding & Structured Information Extraction Report

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model`  
**Regression Fixture:** `data/real_bills/medical/bills.jpeg`  
**Model Weights:** Unchanged (`PP-OCRv6_small_det`, `PP-OCRv6_small_rec`, `PP-DocLayout_plus-L`)

---

## 1. Audited Modules

- `extract_bill_info.py`
- `dynamic_document_geometry.py`
- `dynamic_table_reconstruction.py`
- `dynamic_region_detection.py`
- `run_document_intelligence_optimized.py`

---

## 2. Audit Findings & Implemented Improvements

### 2.1 Label-Value Association & Punctuation/Currency Handling
- **Before:**
  - `find_right_neighbor` and `find_below_neighbor` in `dynamic_document_geometry.py` returned punctuation-only separator tokens (e.g. `":"`) or standalone currency symbol tokens (e.g. `"₹"`) when OCR split them from the value.
  - `extract_inline_after_label` in `dynamic_region_detection.py` could capture trailing punctuation (e.g., `"."` from `"Inv No."`) as an inline value.
  - `bill_number` and `bill_date` only checked inline and right-aligned neighbors; `customer_name` only checked inline and below neighbors; financial fields only checked inline and right neighbors.
  - Adjacent labels (e.g., `"Date:"` next to `"Invoice No:"` when the invoice number was missing) could be misassigned as the value.
- **After:**
  - `find_right_neighbor` and `find_below_neighbor` skip punctuation-only tokens (`_PUNCT_ONLY_RE`), and `find_right_neighbor(..., skip_currency_only=True)` skips standalone currency symbols (`₹`, `Rs.`, `INR`, `$`, `€`, `£`).
  - `extract_inline_after_label` rejects punctuation-only captures.
  - `bill_number`, `bill_date`, `customer_name`, and financial fields (`subtotal`, `discount`, `additional_charges`, `grand_total`) support **inline**, **right-neighbor**, and **below-neighbor** (stacked layout) extraction, while `_is_any_known_label` prevents adjacent labels from being guessed as values.
  - Expanded label patterns (`Inv No.`, `Invoice Number`, `Bill ID`, `Order No.`, `Bill To`, `Sold To`, `Ship To`, `Client Name`, `Issue Date`, `Billing Date`, `Dated`) and guarded `grand_total` against matching `Total Qty` / `Total Items` / `Total Units`.

### 2.2 Vendor / Business Name Selection
- **Before:** `detect_general_fields_dynamic` selected the top-most header/page line unconditionally, which picked generic titles like `"TAX INVOICE"` or `"INVOICE"` on documents that place the document title above the vendor name.
- **After:** Added `GENERIC_TITLE_RE` filtering so generic titles (`TAX INVOICE`, `INVOICE`, `RECEIPT`, `CASH MEMO`, `BILL`, `ORIGINAL`, `DUPLICATE`, `COPY`, `Page N`) are skipped when a non-title vendor line is present in the header/top region, falling back only if no other line exists.

### 2.3 Table Header, Row Detection & Multi-line Descriptions
- **Before:**
  - `reconstruct_table_dynamic` treated row `0` as a table header even when `best_hits == 0` (e.g., headerless receipts).
  - Multi-line description continuation rows merged text without preserving `source_tokens` evidence for the wrapped lines, and could produce `"None ..."` if the prior description cell was `None`.
- **After:**
  - Requires at least `2` semantic column header hits when `table_bbox` is `None` (`1` when `table_bbox` is provided), returning an empty table otherwise.
  - Preserves `source_tokens` (`[{"text", "confidence", "bbox"}]`) on every cell, including all wrapped lines of multi-line item descriptions, and guards `prev_desc.get("text")`.

### 2.4 Evidence Preservation & Currency Extraction
- **Before:**
  - `run_document_intelligence_optimized.py` did not record per-item cell evidence (`raw_text`, `confidence`, `bbox`, `source`, `source_tokens`) in `field_evidence.json`, nor did it extract `currency` dynamically.
  - `tax` only stored the last contributing token in `field_evidence.json` when summing multiple tax lines (e.g. `CGST` + `SGST`).
- **After:**
  - `field_evidence.json` now includes `"items"` with cell-level OCR evidence (`raw_text`, `confidence`, `bbox`, `source`, `source_tokens`) for `sl`, `description`, `quantity`, `unit_price`, and `line_total`.
  - `tax` preserves `"evidence_tokens"` listing all contributing tax tokens.
  - Added `detect_currency_dynamic` (`INR`, `USD`, `EUR`, `GBP`) with OCR evidence, included in `extracted_bill.json["financial"]["currency"]`.

### 2.5 Financial Validation & Discrepancy Reporting
- **Before:**
  - `financial_validation_status` ignored `line_items_valid` (row-level `qty * unit_price == line_total` checks) and did not report missing item columns or row arithmetic mismatches in `discrepancies`.
  - Receipts without a printed `Subtotal:` line failed `sum_matches_subtotal` and `grand_total_formula_valid` even when `sum_of_line_totals - discount + tax + additional_charges == grand_total`.
- **After:**
  - Checks `all_line_items_valid` alongside totals consistency.
  - Reports per-row missing columns (`Row N missing quantity, ...`) and arithmetic mismatches (`Row N arithmetic mismatch: qty x unit_price = expected, printed line_total`).
  - Validates `sum_of_line_totals - discount + tax + additional_charges == grand_total` when `subtotal` is `None`.
  - Adds `difference_subtotal_minus_line_sum` and `difference_total_minus_line_sum` to `financial_validation.json`.

---

## 3. Before / After Comparison on `bills.jpeg`

| Metric / Field | Before (`bills_20261211_220203_0303e4ec`) | After (`bills_20261211_220752_0303e4ec`) |
| :--- | :--- | :--- |
| **Predicted Category** | `general_invoice` | `general_invoice` |
| **Business Name** | `Brand Name` | `Brand Name` |
| **Invoice Number** | `52148` | `52148` |
| **Invoice Date** | `01 / 02 / 2020` | `01 / 02 / 2020` |
| **Customer Name** | `Dwyane Clark` | `Dwyane Clark` |
| **Subtotal / Tax / Grand Total** | `220.0` / `0.0` / `220.0` | `220.0` / `0.0` / `220.0` |
| **Currency** | *(not extracted)* | `USD` (evidence: `$50.00`, conf `0.9997`) |
| **Items Extracted** | `4/4` (`math_valid: true` for all 4) | `4/4` (`math_valid: true` for all 4) |
| **Item Cell Evidence in `field_evidence.json`** | *(not recorded)* | Recorded for all 4 rows (`sl`, `description`, `quantity`, `unit_price`, `line_total`) |
| **Financial Validation Status** | `passed` (`discrepancies: []`) | `passed` (`all_line_items_valid: true`, `difference_subtotal_minus_line_sum: 0.0`, `difference_total_minus_line_sum: 0.0`, `discrepancies: []`) |

---

## 4. Regression Test Results

Added `test_document_understanding_audit.py` (5 unit tests covering stacked labels, generic title skipping, punctuation/currency token skipping, non-guessing on missing values, headerless table rejection, and multi-line description + multi-tax evidence preservation) and ran the full regression suite:

```powershell
.\.venv\Scripts\python.exe -m unittest test_evaluation_metrics.py test_dynamic_pipeline.py test_unified_pipeline.py test_optimized_pipeline.py test_field_extraction_v2.py test_pdf_support.py test_gt_annotation_tool.py test_document_understanding_audit.py -v
```

- **Result:** `Ran 40 tests in 208.068s` — **OK** (0 failures, 0 errors, 0 skipped).

---

## 5. Remaining Limitations

1. **Unseen Real-World Generalization:** Only `bills.jpeg` is available as an end-to-end verified English regression fixture; multi-category unseen English bills (hospital, medical shop, supermarket, restaurant, electricity) still require manually verified ground truth before real-world generalization accuracy can be measured.
2. **Legacy `extract_bill_info.py`:** `extract_bill_info.py` remains a standalone legacy script tied to `outputs/hybrid_v2/` for historical Phase 1–2 experiments; production/unified inference uses `run_document_intelligence_optimized.py` + the `dynamic_*.py` modules.
3. **Single-Table Per Page Selection:** `run_document_intelligence_optimized.py` passes the first `table` layout block per page to `reconstruct_table_dynamic`; documents with multiple separate tables on a single page would need multi-table iteration.
4. **Account / Address Fields:** `business_address`, `account_number`, and `account_name` are not yet extracted dynamically in `detect_general_fields_dynamic`.

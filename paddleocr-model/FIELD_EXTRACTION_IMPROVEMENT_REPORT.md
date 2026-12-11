# Field Extraction & Financial Validation Improvement Report

## 1. Root Cause (`HOTEL CITY LITE` — `1707950853.webp`)
Inspecting `ocr_results.json` proved that `PP-OCRv6_small` already recognized every target field (`'HOTEL CITY LITE'`, `'Name: RAJNISH UPADHYAY'`, `'Invoice No: 7723'`, `'Date: 12 Jul 2023'`, `'Sub-Total:'` + `'₹ 329.5'`, `'Total:  346'`). They were `null` because:
1. `detect_general_fields_dynamic` and `detect_financial_fields_dynamic` only looked for separate right-aligned tokens (`find_right_neighbor`), failing on inline `"Label: Value"` strings.
2. `FINANCIAL_LABELS["subtotal"]` did not match hyphenated `Sub-Total:`.
3. `detect_general_fields_dynamic` required a `header` layout block for `business_name`, which `PP-DocLayout_plus-L` omitted on `1707950853.webp`.
4. `reconstruct_table_dynamic` did not filter summary/tax rows (`Sub-Total`, `CGST`, `SGST`, `Total`) out of `table_bbox`.

## 2. Changes Implemented
- **`dynamic_region_detection.py`:** Added `extract_inline_after_label` (supporting inline `Label: Value` + fallback to spatial neighbors), `top_page_line_fallback` for `business_name`, hyphenated `sub[\s-]*total`, Indian currency (`₹`, `Rs.`, `INR`, commas), and multi-line tax summing.
- **`dynamic_table_reconstruction.py`:** Added `_is_summary_row` to separate summary/tax/payment rows into `summary_rows_separated`.
- **`run_document_intelligence_optimized.py` & DocuSense Studio UI:** Added `financial_validation_status` (`"passed"` vs `"needs_review"`), `difference_total_minus_line_sum`, and `discrepancies` without silently modifying extracted values.

## 3. Before vs. After (`1707950853.webp` Live HTTP Test)

| Field | Before | After |
| :--- | :---: | :---: |
| **`business_name`** | `null` | **`"HOTEL CITY LITE"`** |
| **`bill_number`** | `null` | **`"7723"`** |
| **`bill_date`** | `null` | **`"12 Jul 2023"`** |
| **`customer_name`** | `null` | **`"RAJNISH UPADHYAY"`** |
| **`subtotal`** | `null` | **`329.5`** |
| **`grand_total`** | `null` | **`346.0`** |
| **Summary Rows in `items`** | 6 non-item rows (`Sub-Total`, `CGST`, `SGST`, `Total`, etc.) | Reduced to 2 wrapped `8.25` rows (`Sub-Total`, `CGST`, `SGST`, `Total` separated) |
| **`financial_validation_status`** | `false` (no reason) | **`"needs_review"`** with explicit discrepancy report |

## 4. Test & Build Verification
- **Python Test Suite (`24/24 PASSED` in `37.301s`):** `test_evaluation_metrics.py` (8/8), `test_dynamic_pipeline.py` (5/5, `bills.jpeg` regression preserved), `test_unified_pipeline.py` (4/4), `test_optimized_pipeline.py` (5/5), and `test_field_extraction_v2.py` (2/2).
- **DocuSense Studio Builds:** Backend `tsc` and Frontend `tsc -b && vite build` both passed with **0 errors**.

## 5. Remaining Limitation
- On `1707950853.webp`, `8.25` wrapped onto the line below `CGST: 2.5%` and `SGST: 2.5%`, causing those two `8.25` tokens to appear as standalone rows without a tax label (`tax=2.5` fallback). Multi-line wrapped tax-amount association remains a future improvement.

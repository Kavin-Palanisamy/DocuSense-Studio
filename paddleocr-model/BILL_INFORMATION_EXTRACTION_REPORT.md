# Bill Information Extraction Report (`bills.jpeg`)

## 1. Extraction Architecture (`extract_bill_info.py`)
- **Input:** Hybrid V2 outputs (`reconciled_results.json`, `table_comparison.json`)—no duplicate OCR or layout inference required (`3.19 ms` post-processing time).
- **Document Classification:** Rule-based keyword evidence across 6 categories (`hospital_bill`, `medical_shop_receipt`, `supermarket_receipt`, `restaurant_bill`, `electricity_bill`, `general_invoice`). No trained ML classifier is claimed. Classified `bills.jpeg` as **`general_invoice`**.
- **Geometry-Based Association:** Associates `Invoice#`, `Date`, `Sub Total:`, `Tax:`, and `Total:` with horizontally right-aligned values (`abs(cy - ly) <= 14px, cx > lx`), `Invoice to:` with the vertically adjacent customer name, and table cells via geometry-reconstructed rows/columns.
- **Evidence Preservation:** Every field in `field_evidence.json` stores `extracted_value`, `raw_recognized_text`, `bounding_box`, `source_pipeline`, `ocr_confidence`, `extraction_method`, `validation_status`, and `needs_manual_verification`.

## 2. Field-Level Extraction Evaluation (vs. Verified `bills.txt`)

| Field | Expected (Ground Truth) | Extracted Value | Status |
| :--- | :--- | :--- | :--- |
| **Business Name** | `Brand Name` | `Brand Name` | **Exact Match** |
| **Bill / Invoice #** | `52148` | `52148` | **Exact Match** |
| **Bill Date** | `01 / 02 / 2020` | `01 / 02 / 2020` | **Exact Match** |
| **Customer Name** | `Dwyane Clark` | `Dwyane Clark` | **Exact Match** |
| **Item Descriptions** | 4 items | 4 items | **4/4 Exact Match** |
| **Quantities** | `[1, 3, 2, 1]` | `[null, 3, 2, 1]` | **3/4 Match** (`1` missing, `0` incorrect) |
| **Unit Prices** | `[50.0, 20.0, 10.0, 90.0]` | `[50.0, 20.0, 10.0, 90.0]` | **4/4 Exact Match** |
| **Line Totals** | `[50.0, 60.0, 20.0, 90.0]` | `[50.0, 60.0, 20.0, 90.0]` | **4/4 Exact Match** |
| **Subtotal** | `220.0` | `220.0` | **Exact Match** |
| **Tax** | `0.0` | `0.0` | **Exact Match** |
| **Grand Total** | `220.0` | `220.0` | **Exact Match** |
| **Account Number** | `1234 5678 9012` | `1234 5678 9012` | **Exact Match** |
| **Account Name** | `Lorem Ipsum` | `Lorem lpsum` | **Incorrect** (`l` vs `I` small-font OCR error) |
| **Discount / Charges / Address** | Not present | `null` | **Correctly Null** (not invented) |

## 3. Financial Validation Results (`validation_results.json`)
- **Line Math (`Qty × Unit Price = Line Total`):**
  - Rows 2–4: **Passed** (`20×3=60`, `10×2=20`, `90×1=90`).
  - Row 1: **Flagged** (`missing_quantity_in_ocr`; `qty=null`, value not fabricated).
- **Document Totals:** `sum(line_totals) = 220.0 == subtotal (220.0)` (**Passed**) and `subtotal - 0 + 0 + 0 = 220.0 == grand_total` (**Passed**).

## 4. Category Generalization Status
Configs for `hospital_bill`, `medical_shop_receipt`, `supermarket_receipt`, `restaurant_bill`, and `electricity_bill` are prepared in `CATEGORY_EXTRACTION_CONFIGS`, with `tested: false` until genuine samples from those categories are provided.

## 5. Saved Outputs (`outputs/information_extraction/`)
- `extracted_bill.json`
- `extracted_items.json`
- `field_evidence.json`
- `validation_results.json`
- `field_evaluation.json`

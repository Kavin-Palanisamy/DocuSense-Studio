# Category-Specific Document Extraction Engine Report

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model`  
**Module:** `category_extractors.py`  
**Integrated Pipeline:** `run_document_intelligence_optimized.py`  
**OCR Model Weights:** Unchanged (`PP-OCRv6_small_det`, `PP-OCRv6_small_rec`, `PP-DocLayout_plus-L`)

---

## 1. Modular Architecture

- Created `category_extractors.py` with a unified `BaseCategoryExtractor` interface (`extract(tokens, layout_blocks, items, item_evidence) -> dict`), `EXTRACTOR_REGISTRY`, `get_extractor(document_type)`, and `extract_by_category(classification, ...)`.
- Every extractor returns a uniform frontend-ready JSON contract:
  - `extractor_category`
  - `fields` (category-specific scalar fields, `null` when missing — never guessed)
  - `items` (structured line items where applicable)
  - `evidence` (per-field `value`, `raw_text`, `confidence`, `bbox`, `source_region`, `extraction_method`, `validation_status`, `needs_manual_review`)
  - `validation` (`status`, `checks`, `discrepancies`)

---

## 2. Implemented Category Extractors & Validation Rules

| Category | Extracted Fields | Category-Specific Validation Rules |
| :--- | :--- | :--- |
| **`general_invoice`** (`GeneralInvoiceExtractor`) | `invoice_number`, `invoice_date`, `vendor`, `customer`, `subtotal`, `tax`, `discount`, `grand_total`, `currency`, `line_items` | Line item math (`qty * unit_price == line_total`), `sum_of_line_totals == subtotal`, `subtotal - discount + tax + additional_charges == grand_total` |
| **`medical_bill`** (`MedicalBillExtractor`) | `hospital_or_clinic_name`, `patient_name`, `bill_number`, `consultation_charges`, `medicine_charges`, `laboratory_charges`, `other_charges`, `total_amount` | `consultation + medicine + laboratory + other == total_amount` (when component charges are present) and `total_amount` presence |
| **`restaurant_receipt`** (`RestaurantReceiptExtractor`) | `restaurant_name`, `order_number`, `date`, `food_items` (description, quantity, unit_price, line_total), `tax_gst`, `total_amount` | Line item math and `sum(food_items) + tax_gst + additional_charges == total_amount` |
| **`supermarket_receipt`** (`SupermarketReceiptExtractor`) | `store_name`, `receipt_number`, `date`, `products` (description, quantity, unit_price, line_total), `discounts`, `tax`, `total_amount` | Line item math and `sum(products) - discounts + tax == total_amount` |
| **`electricity_bill`** (`ElectricityBillExtractor`) | `electricity_provider`, `consumer_number`, `billing_period`, `previous_reading`, `current_reading`, `units_consumed`, `fixed_charges`, `energy_charges`, `tax`, `amount_payable`, `due_date` | `current_reading - previous_reading == units_consumed` and `fixed_charges + energy_charges + tax == amount_payable` |
| **`unknown_document`** (`UnknownDocumentExtractor`) | `business_name`, `bill_number`, `bill_date`, `grand_total` | Always flags `status: "needs_review"` (`classification_uncertain: true`) |

### Additional Bug Fixes Identified During Audit & Testing
- **`TAX INVOICE` false match:** `detect_financial_fields_dynamic` in `dynamic_region_detection.py` now excludes `"TAX INVOICE"` from `tax` label matching and skips colon-labeled lines in below-neighbor fallback.
- **Adjacent-label non-guessing:** `_looks_like_labeled_token` in `category_extractors.py` prevents neighboring colon-delimited labels (e.g., `"Previous Reading: 1000"` below an empty `"Consumer No:"`) from being captured as the value.

---

## 3. Pipeline Integration & `bills.jpeg` Verification

Integrated `extract_by_category` into `run_document_intelligence_optimized.py`:
- Preserved `extracted_bill.json["general"]`, `["financial"]`, `["items"]`, `financial_validation.json`, and `field_evidence.json` for 100% backward compatibility.
- Added `extracted_bill.json["category_extraction"]`, `field_evidence.json["category_evidence"]`, and standalone `category_extraction.json`.
- **Verified on `bills.jpeg` (`outputs/unified_optimized/bills_20261213_121337_0303e4ec/category_extraction.json`):**
  - `extractor_category`: `"general_invoice"`
  - `fields`: `invoice_number="52148"`, `invoice_date="01 / 02 / 2020"`, `vendor="Brand Name"`, `customer="Dwyane Clark"`, `subtotal=220.0`, `tax=0.0`, `discount=null`, `grand_total=220.0`, `currency="USD"`
  - `items`: `4/4` items with `math_valid: true`
  - `evidence`: Full `raw_text`, `confidence`, `bbox`, and `source_region` recorded for every field.

---

## 4. Unit & Regression Test Results

Created `test_category_extractors.py` (8 unit tests using clearly labelled **SYNTHETIC** fixtures covering all 5 categories, `unknown_document`, missing values/discrepancies, and the common `BaseCategoryExtractor` interface) and ran the full regression suite:

```powershell
.\.venv\Scripts\python.exe -m unittest test_evaluation_metrics.py test_dynamic_pipeline.py test_unified_pipeline.py test_optimized_pipeline.py test_field_extraction_v2.py test_pdf_support.py test_gt_annotation_tool.py test_document_understanding_audit.py test_document_classifier.py test_category_extractors.py -v
```

- **Result:** `Ran 57 tests in 112.528s` — **OK** (0 failures, 0 errors, 0 skipped).

---

## 5. Limitations

1. **Real-World Evaluation Coverage:** Only `bills.jpeg` (`general_invoice`) has been evaluated end-to-end on a genuine image; the `medical_bill`, `restaurant_receipt`, `supermarket_receipt`, and `electricity_bill` extractors are verified on **synthetic** unit-test fixtures and still require genuine unseen documents for real-world accuracy measurement.
2. **Label-Based Medical / Utility Formats:** Medical bills or electricity bills that place charges exclusively inside complex multi-column tables rather than labeled lines will need category-specific table-row mapping in a future iteration.
3. **Frontend Integration:** `category_extraction` is ready in `extracted_bill.json` and `category_extraction.json`, but the React UI (`doc-intelligence-studio`) has not yet been updated to render category-specific views.

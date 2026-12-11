# Genuine Document Validation Preparation Report

## 1. Dataset Inventory & Eligibility Audit
- **Independent Dataset Path:** `data/independent_bills/` (`medical/`, `supermarket/`, `restaurant/`, `electricity/`, `general_invoices/`, `hospital/`)
- **Ground Truth Paths:** `data/independent_ground_truth/text/<doc_id>.txt` and `data/independent_ground_truth/fields/<doc_id>.json`
- **Eligible Genuine Unseen English Documents Found:** **`0`** (`0` images, `0` ground-truth files)
- **Excluded Documents (`data/real_bills/`, NOT counted as independent tests):**
  - `medical/bills.jpeg` — Regression-only placeholder invoice
  - `hospital/OIP (1).webp` — Illustrative software sample (`DUMMY PATIENT`)
  - `restaurant/1707950853.webp` — Illustrative digital template (`HOTEL CITY LITE`)
  - `supermarket/grocery-...webp` — Stock vector illustration with `"dreamstime"` watermark
  - `electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg` — Bilingual Hindi + English utility screenshot (Hindi excluded from English evaluation)

## 2. Evaluation Metrics (`run_independent_validation.py`)
- **Number of Eligible Documents:** `0`
- **CER / WER:** `N/A` (blocked by `0` eligible documents)
- **Numeric Extraction Accuracy:** `N/A`
- **Field Extraction Accuracy:** `N/A`
- **Financial Validation Accuracy:** `N/A`
- **Processing Time & Memory Usage:** `N/A` *(frozen regression baseline on `bills.jpeg` remains `17.220s` warm / `656.3 MB` RSS)*

## 3. Category-Wise Results

| Category | Eligible Docs | Status | CER / WER | Field / Financial Accuracy |
| :--- | :---: | :--- | :---: | :---: |
| `medical` | `0` | **Missing Data** | `N/A` | `N/A` |
| `supermarket` | `0` | **Missing Data** | `N/A` | `N/A` |
| `restaurant` | `0` | **Missing Data** | `N/A` | `N/A` |
| `electricity` | `0` | **Missing Data** | `N/A` | `N/A` |
| `general_invoices` | `0` | **Missing Data** | `N/A` | `N/A` |
| `hospital` | `0` | **Missing Data** | `N/A` | `N/A` |

## 4. Ground-Truth Annotation Schema Verified (`data/ground_truth/schema.json`)
Every eligible document requires:
1. Complete text transcription in `data/independent_ground_truth/text/<doc_id>.txt`
2. Structured JSON in `data/independent_ground_truth/fields/<doc_id>.json` containing: `document_id`, `verified_category`, `document_type`, `language` (`"en"`), `business_name`, `business_address`, `bill_number`, `bill_date`, `customer_name`, `items` (`description`, `quantity`, `unit_price`, `line_total`), `subtotal`, `discount`, `tax`, `additional_charges`, `grand_total` (with `null` for absent fields; never generated from OCR output).

## 5. Evaluation Blockers & Exact Next Actions
- **Blocker:** `BLOCKED_NO_GENUINE_ENGLISH_DOCUMENTS` — zero genuine, unseen English bills are present in `data/independent_bills/`.
- **Next Actions:**
  1. Place anonymized genuine English bills (photos/scans/PDFs) into `data/independent_bills/{medical,supermarket,restaurant,electricity,general_invoices}/` using unique document IDs (e.g., `med_001.jpg`, `sup_001.jpg`).
  2. Manually transcribe each document's text into `data/independent_ground_truth/text/<doc_id>.txt` and structured fields into `data/independent_ground_truth/fields/<doc_id>.json`.
  3. Run `.\.venv\Scripts\python.exe run_independent_validation.py` to execute the frozen `PP-OCRv6_small` + `PP-StructureV3` + dynamic pipeline evaluation.

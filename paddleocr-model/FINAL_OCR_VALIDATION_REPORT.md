# Final Independent Real-World OCR Validation Report

**Model Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model`  
**Frozen OCR Baseline:** `PP-OCRv6_small_det` + `PP-OCRv6_small_rec` + `PP-StructureV3` (`PP-DocLayout_plus-L`) via `run_document_intelligence_optimized.py`

---

## 1. Independent Dataset Inventory & Separation

| Dataset Group | Files | Status |
| :--- | :--- | :--- |
| **Genuine Unseen English (`data/independent_bills/`)** | **0 / 25** (`medical: 0/5`, `supermarket: 0/5`, `restaurant: 0/5`, `electricity: 0/5`, `general_invoices: 0/5`) | `BLOCKED_NO_GENUINE_ENGLISH_DOCUMENTS` |
| **Regression Fixture (`data/real_bills/medical/bills.jpeg`)** | 1 document (`data/ground_truth/bills.txt`, `fields/bills.json`) | Excluded from independent generalization metrics |
| **Synthetic / Illustrative / Stock Fixtures** | `data/samples/hospital_bill_sample.png`, `data/real_bills/hospital/OIP (1).webp`, `data/real_bills/restaurant/1707950853.webp`, `data/real_bills/supermarket/grocery-cash-receipt-food-prices-america-vector-paper.webp` | Excluded from genuine real-world evaluation |
| **Non-English Excluded** | `data/real_bills/electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg` (Hindi/English MPWZ) | Excluded from English-only baseline evaluation |

---

## 2. Pipeline & Validation Verification

1. **Ground-Truth Annotation Tool (`gt_annotation_tool.py` & `test_gt_annotation_tool.py`):**
   - Verified `3/3` unit tests (`0.095s`).
   - `gt_annotation_tool.py --validate` returned `total_documents: 0`, `valid_documents: 0`, `invalid_documents: 0`, `orphan_ground_truth_files: []`.
2. **Independent Evaluation Pipeline (`run_independent_validation.py` & `test_independent_validation.py`):**
   - Supports all 5 target categories (`medical`, `supermarket`, `restaurant`, `electricity`, `general_invoices`) with category-specific total key mapping (`total_amount`, `grand_total`, `amount_payable`), CER/WER (raw & normalized), numeric accuracy, field extraction accuracy, financial validation status, inference time, and RSS memory tracking.
   - Verified `2/2` unit tests (`0.006s`) on synthetic fixtures.
   - Executed `run_independent_validation.py` -> wrote `outputs/independent_validation/independent_results.json` with `status: BLOCKED_NO_GENUINE_ENGLISH_DOCUMENTS` (`0/25`).
3. **Existing Frozen OCR Regression Suite:**
   - `test_evaluation_metrics.py`, `test_document_classifier.py`, `test_category_extractors.py`, `test_dynamic_pipeline.py`, `test_optimized_pipeline.py`, `test_document_understanding_audit.py`, `test_pdf_support.py`: **47/47 passed (`110.112s`)**.
   - Dynamic regression on `bills.jpeg`: passed in `7.641s` (`descs=4/4`, `qtys=[1, 3, 2, 1]`, `SL` header recovered at `0.9956` confidence).

---

## 3. Category-Wise Independent Evaluation Results

| Category | Target | Genuine Unseen Available | CER / WER | Numeric & Field Accuracy | Financial Validation | Inference Time / Memory |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| `medical` | 5 | **0** | Not evaluated (no unseen samples) | Not evaluated | Not evaluated | Not evaluated |
| `supermarket` | 5 | **0** | Not evaluated (no unseen samples) | Not evaluated | Not evaluated | Not evaluated |
| `restaurant` | 5 | **0** | Not evaluated (no unseen samples) | Not evaluated | Not evaluated | Not evaluated |
| `electricity` | 5 | **0** | Not evaluated (no unseen samples) | Not evaluated | Not evaluated | Not evaluated |
| `general_invoices` | 5 | **0** | Not evaluated (no unseen samples) | Not evaluated | Not evaluated | Not evaluated |

---

## 4. Limitations & Remaining Actions

- **Primary Blocker:** Zero genuine, anonymized, unseen English bills/receipts are currently stored in `data/independent_bills/`. Therefore, real-world generalization accuracy across the five categories cannot be claimed yet.
- **Remaining Actions:**
  1. Collect and anonymize up to 5 genuine English documents per category into `data/independent_bills/{medical,supermarket,restaurant,electricity,general_invoices}/`.
  2. Run `.\.venv\Scripts\python.exe gt_annotation_tool.py --generate` to scaffold `.txt` and `.json` templates under `data/independent_ground_truth/`.
  3. Manually transcribe and verify each `.txt` and `.json` file (setting `"verified": true`), then run `.\.venv\Scripts\python.exe gt_annotation_tool.py --validate`.
  4. Execute `.\.venv\Scripts\python.exe run_independent_validation.py` to compute real-world CER, WER, numeric accuracy, field extraction accuracy, financial validation accuracy, latency, and memory across all 5 categories.

# Independent Document Validation Report

## 1. Frozen Baseline (`outputs/independent_validation/frozen_baseline.json`)
- **English OCR:** `PP-OCRv6_small_det` + `PP-OCRv6_small_rec` (CPU, `enable_mkldnn=False`)
- **Tamil OCR:** `PP-OCRv5_server_det` + `ta_PP-OCRv5_mobile_rec` (CPU, `enable_mkldnn=False`)
- **Layout & Table:** `PP-StructureV3` (`PP-DocLayout_plus-L` + `SLANeXt_wired` + `SLANet_plus` + `RT-DETR-L`)
- **Regression Document (`data/real_bills/medical/bills.jpeg`, excluded from independent set):**
  - Norm CER `0.1942`, Norm WER `0.2982`, Numeric Accuracy `0.9630`, Table Cell Accuracy `1.00` (`5/5` tests passed in `4.813s`).

## 2. Category Verification & `bills.jpeg` Mismatch Analysis
- **`bills.jpeg` Mismatch:** `bills.jpeg` was placed in `data/real_bills/medical/`, so folder-based validation assigned `verified_category="medical"`. However, visually `bills.jpeg` is a generic placeholder invoice (`Brand Name`, `INVOICE`, `Lorem Ipsum Dolor`), which is why the rule-based classifier predicts `general_invoice`.
- **Policy:** In independent validation, `actual_category` (manually verified from document content) is stored separately from `folder_category` and `model_predicted_category`.

## 3. Independent Dataset Inventory (`data/independent_bills/`, Target: 25 Unseen Documents)

| Category | Target | Unseen Available | Status |
| :--- | :---: | :---: | :--- |
| `hospital/` | `5` | `0` | **Missing Documents** |
| `medical/` | `5` | `0` | **Missing Documents** (`bills.jpeg` excluded as regression-only) |
| `supermarket/` | `5` | `0` | **Missing Documents** |
| `restaurant/` | `5` | `0` | **Missing Documents** |
| `electricity/` | `5` | `0` | **Missing Documents** |
| **Total** | **`25`** | **`0`** | **`BLOCKED_NO_UNSEEN_DOCUMENTS`** |

## 4. Independent Evaluation Results
- **Tested Unseen Documents:** `0`
- **OCR / Table / Field / Classification Accuracy:** Not measured (`null` — no unseen genuine documents available; no synthetic or fake results generated).
- **Generalization Status:** Cross-category accuracy **cannot be claimed** until unseen genuine documents and verified ground-truth files are added to `data/independent_bills/` and `data/independent_ground_truth/`.

## 5. How to Run Independent Validation Once Unseen Bills Are Added
1. Place unseen genuine bills in `data/independent_bills/<category>/<doc_id>.<ext>`.
2. Place manually verified transcriptions in `data/independent_ground_truth/text/<doc_id>.txt` and structured JSONs in `data/independent_ground_truth/fields/<doc_id>.json`.
3. Run `.\.venv\Scripts\python.exe run_independent_validation.py`.

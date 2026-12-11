# English Document Intelligence Progress Report

## 1. Frozen English Pipeline Architecture
- **OCR:** `PP-OCRv6_small_det` + `PP-OCRv6_small_rec` (`lang="en"`, `device="cpu"`, `enable_mkldnn=False`)
- **Layout & Table:** `PP-StructureV3` (`PP-DocLayout_plus-L`, `SLANeXt_wired`, `SLANet_plus`, `RT-DETR-L`)
- **Reconciliation & Dynamic Modules:** `hybrid_v2.py`, `dynamic_document_geometry.py`, `dynamic_table_reconstruction.py`, `dynamic_region_detection.py`, `extract_bill_info.py`
- **Exploratory Hindi Separation:** All Hindi artifacts (`outputs/exploratory_hindi/`, `HINDI_ELECTRICITY_OCR_EXPERIMENT_REPORT.md`) remain unchanged and strictly excluded from the main English pipeline.

## 2. Regression Baseline (`bills.jpeg`, `5/5` Tests Passed)
- **Normalized CER:** `19.42%` | **Normalized WER:** `29.82%`
- **Numeric Accuracy:** `96.30%` (`26/27`)
- **Table Cell Accuracy:** `100%` (`4/4` descriptions, `4/4` quantities, `4/4` unit prices, `4/4` line totals)
- **Financial Validation:** Passed (`sum(line_totals) = 220.0 == subtotal == grand_total`)

## 3. Independent English Dataset Status (`data/independent_bills/`, Target: 25 Genuine English Bills)

| Category | Target | Genuine English Available | Status |
| :--- | :---: | :---: | :--- |
| `hospital/` | `5` | `0` | **Missing** (`OIP (1).webp` excluded as illustrative sample) |
| `medical/` | `5` | `0` | **Missing** (`bills.jpeg` excluded as regression-only) |
| `supermarket/` | `5` | `0` | **Missing** (`grocery-...webp` excluded as watermarked stock vector) |
| `restaurant/` | `5` | `0` | **Missing** (`1707950853.webp` excluded as digital mockup) |
| `electricity/` | `5` | `0` | **Missing** (`e7233e3ef37d71f22d783e20f8fd2661.jpg` excluded as bilingual `hi+en`) |
| **Total** | **`25`** | **`0`** | **`BLOCKED_NO_GENUINE_ENGLISH_DOCUMENTS`** |

## 4. Remaining Limitations & Next Steps
- Cross-category English generalization **cannot** be claimed until genuine English-language photographs/scans and manually verified ground truths (`text/` + `fields/`) are added to `data/independent_bills/` and `data/independent_ground_truth/`.
- Once genuine English documents are provided, run `run_independent_validation.py` and `evaluate_dynamic_multi_document.py` to measure out-of-sample CER/WER, table cell accuracy, field extraction, financial validation, latency, and RAM.

# Multi-Layout Generalization & Evaluation Report

## 1. Dataset & Language Scope
- **English Documents Tested:** `1` (`medical/bills.jpeg`, `status: preliminary_single_document`)
- **Tamil Documents Tested:** `0` (`NOT APPLICABLE — 0 Tamil documents in dataset`)
- **Missing Categories (`0` documents):** `hospital`, `supermarket`, `restaurant`, `electricity`
- **Reliability Note:** Category-level macro averages below reflect `n = 1` document and **cannot** be used to claim cross-category generalization until genuine samples from all 5 categories are tested.

## 2. Dynamic Pipeline Results (`bills.jpeg`, Sequential Execution)

| Metric | Measured Score | Notes |
| :--- | :---: | :--- |
| **Raw CER / Norm CER** | `0.1957` / `0.1942` | `PP-OCRv6_small` |
| **Raw WER / Norm WER** | `0.3070` / `0.2982` | `PP-OCRv6_small` |
| **Exact Document Match** | `false` | — |
| **Business Name / Bill # / Date** | `1.0` / `1.0` / `1.0` | Dynamic geometry |
| **Item Description Accuracy** | `0.25` (`1/4`) | `SL.` header missed by OCR, so `2/3/4` merged into `description` |
| **Quantity Accuracy** | **`1.0`** (`4/4`) | Recovered Row 1 `1` via dynamic missing-cell crop |
| **Unit Price / Line Total Accuracy** | **`1.0`** / **`1.0`** (`4/4`) | Dynamic header-center clustering |
| **Subtotal / Tax / Grand Total** | **`1.0`** / **`1.0`** / **`1.0`** | Dynamic bottom-up financial detection |
| **Table Cell Accuracy (Mean)** | `0.8125` | Mean of Description, Qty, Price, Total |
| **Classification Accuracy** | `1.0` | Rule-based `general_invoice` == `document_type` |

## 3. Performance & Memory (`evaluate_dynamic_multi_document.py`)
- **OCR (`PP-OCRv6_small`):** Init `5.086s`, Inference `9.789s`, RSS `483.9 MB`
- **Layout (`PP-StructureV3`):** Init `6.743s`, Inference `29.444s`, RSS `1510.5 MB` (peak when loaded after OCR)
- **Dynamic Table Reconstruction:** `0.0008s`
- **Information Extraction + Targeted Crop:** `0.1497s`
- **Total Document Processing:** `39.383s`

## 4. Error Analysis & Remaining Limitations
- **Unlabeled Leftmost Serial Column:** When `PP-OCRv6_small` misses a narrow header like `SL.`, `reconstruct_table_dynamic` assigns serial numbers (`2, 3, 4`) to the nearest detected header (`Item Description`), reducing `item_description_acc` to `0.25`. Fix: detect narrow integer-only left-edge columns (`x < desc_x1`) as an implicit `sl` column.
- **Peak Memory:** `1510.5 MB` RSS when `ocr_small` is kept alive for targeted crop recovery alongside `PP-StructureV3`; unloading `PP-StructureV3` before targeted crop recovery keeps memory lower.

## 5. Saved Outputs (`outputs/multi_document/`)
- `dataset_validation.json`
- `dynamic_evaluation_results.json`

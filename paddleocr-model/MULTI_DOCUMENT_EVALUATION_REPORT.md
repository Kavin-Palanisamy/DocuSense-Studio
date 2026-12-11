# Multi-Document Evaluation Report

## 1. Dataset Summary (Target: 25 Genuine Documents, 5 per Category)

| Category | Target | Available | Status | Documents |
| :--- | :---: | :---: | :--- | :--- |
| `hospital/` | `5` | `0` | **Missing Documents** | — |
| `medical/` | `5` | `1` | **Evaluated (Partial)** | `bills.jpeg` |
| `supermarket/` | `5` | `0` | **Missing Documents** | — |
| `restaurant/` | `5` | `0` | **Missing Documents** | — |
| `electricity/` | `5` | `0` | **Missing Documents** | — |
| **Total** | **`25`** | **`1`** | **4 categories empty** | `bills.jpeg` |

> [!IMPORTANT]
> No fake documents or fabricated metrics were generated for the 4 empty categories (`hospital`, `supermarket`, `restaurant`, `electricity`). Generalization across those formats **cannot be claimed** until genuine samples and verified ground-truth transcriptions are added.

## 2. Category-Wise Results (`medical/bills.jpeg`, English-Only)
- **Rule-Based Classification:** Predicted `general_invoice` (matched `invoice`, `invoice#`, `invoice to`, `sub total`, `payment info`, `terms & conditions`), whereas the file resides in `medical/`. (Rule-based keyword scoring is **not** a trained ML classifier.)
- **English OCR (`PP-OCRv6_small`):**
  - Raw CER: `0.1957` | Normalized CER: `0.1942`
  - Raw WER: `0.3070` | Normalized WER: `0.2982`
  - Numeric Accuracy: `0.9259` (`25/27` standalone) → **`0.9630`** (`26/27` with targeted `row1_qty` crop)
  - Field Extraction (`extract_bill_info.py`): `4/4` item descriptions, `4/4` unit prices, `4/4` line totals, `4/4` quantities (with targeted crop), exact subtotal/tax/total (`220.0` / `0.0` / `220.0`); `account_name` (`Lorem lpsum`) flagged uncertain.
- **PP-StructureV3:**
  - Normalized CER: `0.5609` | Normalized WER: `0.6579` | Numeric Accuracy: `0.6296` (`9` layout blocks, `1` HTML table; omitted right-hand summary block).
- **Tamil Model (`PP-OCRv5_tamil`):** **NOT APPLICABLE** (`bills.jpeg` is English-only; no Tamil documents are present in `data/real_bills/`).

## 3. Performance & Memory (`evaluate_multi_document.py`, Sequential Execution)
- **Total Pipeline Time:** `55.794s`
- **`PP-OCRv6_small`:** Init + 1 inference (`~10s`), `RSS ~395.4 MB`.
- **`PP-StructureV3`:** Init + 1 inference (`~30–40s`), `RSS ~809.3 MB`.

## 4. Generalization Limitations Identified
The following rules in the current codebase are **specific to `bills.jpeg`** and must be generalized before testing new layouts:
1. `hybrid_v2.py`: `col_index(cx)` uses fixed pixel thresholds (`215, 370, 445, 490`) tied to `bills.jpeg`'s `736×736` resolution.
2. `run_targeted_crops.py`: Uses hardcoded crop boxes `[440, 275, 500, 315]` and `[222, 583, 290, 617]`.
3. `extract_bill_info.py`: Assumes English labels (`Invoice#`, `Date`, `Invoice to:`, `Sub Total:`, `Tax:`, `Total:`) and horizontal right-alignment.

## 5. Recommended Architecture
- Run **`PP-OCRv6_small` → `PP-StructureV3` → Hybrid V2 → `extract_bill_info.py`** sequentially to stay within 8 GB RAM.
- Replace fixed X-pixel column thresholds with **header-relative X-clustering** (derived dynamically from detected column header bounding boxes) and replace fixed crop boxes with **missing-cell bounding-box interpolation** before evaluating the remaining 24 documents.

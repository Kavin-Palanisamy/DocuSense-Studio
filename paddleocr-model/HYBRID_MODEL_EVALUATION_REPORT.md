# Hybrid Document Intelligence Evaluation Report (`bills.jpeg`)

## 1. Architecture Overview (`hybrid_v2.py`)
- **Primary OCR Source:** Standalone `PP-OCRv6_small` (`53` lines, preserving all text, bounding boxes, confidences, and reading order).
- **Structural Source:** `PP-StructureV3` (`9` layout blocks + table bounding box `[186.3, 252.1, 552.1, 496.7]`).
- **Reconciliation Rule:** Every standalone OCR line is mapped to a `PP-StructureV3` layout region by bounding-box geometry. Lines outside detected layout blocks (`8` lines, including `Sub Total:`, `$220.00`, `Tax:`, `0.00%`, `Total:`, `$220.00`, `Authorised Sign`) are tagged `unassigned_region` and **preserved**—never discarded.
- **Geometry-Based Table Reconstruction:** Clusters standalone OCR tokens inside `table_bbox` by Y-center (rows) and X-center (columns), fixing Row 1's `$50.00` header-cell shift without modifying raw OCR values.

## 2. Experimental Comparison (`bills.jpeg`)

| Pipeline | Norm CER | Norm WER | Numeric Accuracy | Warm Inference (s) | Memory RSS (MB) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **A. Standalone `PP-OCRv6_small`** | **`0.1942`** (19.42%) | **`0.2982`** (29.82%) | **`0.9259`** (`25/27`) | **`9.444s`** | **`395.4 MB`** |
| **B. `PP-StructureV3` Only** | `0.5609` (56.09%) | `0.6579` (65.79%) | `0.6296` (`17/27`) | `29.807s` | `809.3 MB` |
| **C. Hybrid v1 (`Structure + Crop`)** | — | — | `0.7407` (`20/27`) | — | — |
| **D. Hybrid v2 (`Primary OCR + Structure + Geometry Table`)** | **`0.1942`** (19.42%) | **`0.2982`** (29.82%) | **`0.9259`** (`25/27`) | `9.444s` + `1.07s` reconcile (if cached/sequential) | Sequential (`395.4 MB` / `809.3 MB`) |

## 3. Financial Validation Results (`outputs/hybrid_v2/financial_validation.json`)
- **Reconstructed Table:** `5` rows (1 header + 4 line items), fixing Row 1's `$50.00` alignment.
- **Line Items:**
  - Row 1 (`Lorem Ipsum Dolor`): `unit_price=50.0`, `qty=null` (missing in OCR), `line_total=50.0` — **Flagged** (`Missing or unverified Qty/Price/Total`).
  - Rows 2–4: `20.0 × 3 = 60.0`, `10.0 × 2 = 20.0`, `90.0 × 1 = 90.0` (`math_valid=True`).
- **Totals Check:** `sum(line_totals) = 220.0 == subtotal (220.0) == grand_total (220.0)` (`True`).

## 4. Saved Outputs (`outputs/hybrid_v2/`)
- `ocr_primary.json` — Standalone `PP-OCRv6_small` detections
- `layout_blocks.json` — `PP-StructureV3` layout blocks
- `table_comparison.json` — Original `PP-StructureV3` HTML table vs. geometry-reconstructed table
- `reconciled_results.json` — All 53 reconciled lines with `layout_region`, `source`, `confidence`, and `crop_conflicts`
- `financial_validation.json` — Line-item and total arithmetic checks
- `comparison_summary.json` — Metrics across Pipelines A, B, C, D
- `hybrid_v2_visualization.png` — Overlay of layout boxes (green), assigned OCR (blue), and preserved unassigned OCR (orange)

## 5. Limitations & Recommendations
- **Limitation:** Row 1 `Qty.` (`1`) and `SL.` (`1`) are missed at the OCR detection stage on `bills.jpeg`, so geometry clustering cannot recover tokens that were never detected.
- **Recommendation:** Deploy **Hybrid v2** sequentially on this 8 GB CPU laptop: use `PP-OCRv6_small` as the lossless primary text/numeric source and `PP-StructureV3` for layout/table boundaries, preserving all `unassigned_region` detections.

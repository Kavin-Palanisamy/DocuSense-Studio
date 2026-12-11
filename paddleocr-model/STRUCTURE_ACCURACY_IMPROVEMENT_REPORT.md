# PP-StructureV3 Accuracy Improvement & Reconciliation Report (`bills.jpeg`)

## 1. Root Cause of Missing Summary Information
- Inspecting `outputs/pp_structure_v3/bills_res.json` proved that `overall_ocr_res` **already detected all 53 lines**, including `Sub Total:`, `$220.00`, `Tax:`, `Total:`, and `$220.00`.
- However, `PP-DocLayout_plus-L` (`layout_det_res`) only emitted 11 boxes at default thresholds and **omitted the right-hand summary region** (`x ≈ 380–580, y ≈ 495–645`).
- Because `PP-StructureV3` filters `overall_ocr_res` into `layout_det_res` boxes to build `parsing_res_list`, all OCR lines outside detected layout boxes were dropped from `parsing_res_list` and Markdown.

## 2. Layout Parameter Experiments (`PP-StructureV3` + `PP-OCRv6_small`)

| Configuration | Init (s) | Inference (s) | RSS (MB) | Raw Layout Boxes | Parsing Blocks | Captured `$220.00` Summary? |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Baseline (Default)** | `17.028` | `29.807` (warm avg) | `809.3` | `11` | `9` | **No** (`False`) |
| **`layout_threshold=0.25`** | — | `48.555` | — | `25` | `11` | **Yes** (`True`) |
| **`layout_unclip_ratio=1.2`** | — | `35.794` | — | `11` | `9` | **No** (`False`) |

## 3. Region-Specific Crop OCR (`summary_crop.png`, `box=[380, 495, 580, 645]`)
Running `PP-OCRv6_small` directly on the cropped right-hand summary recovered **all 7 lines** cleanly:
- `Sub Total:` (`0.9780`) | `$220.00` (`0.9972`)
- `Tax:` (`0.9958`) | `0.00%` (`0.9796`)
- `Total:` (`0.9995`) | `$220.00` (`0.9998`)
- `Authorised Sign` (`0.9824`)
- Saved crop & overlay: `outputs/pp_structure_v3/summary_crop.png` and `visualizations/pp_structure_v3/summary_crop_ocr.png`.

## 4. Table Row 1 Alignment Root Cause
- Inspecting `table_res_list[0].cell_box_list` showed that `RT-DETR-L_wired_table_cell_det` merged the dark `Price` and `Qty.` header cells vertically into Row 1 (`y = 254.2 .. 311.9`) because there is no horizontal border line separating the dark header bar (`y = 252..276`) from the white Row 1 (`y = 276..312`).
- As a result, Row 1's `$50.00` was assigned to the `price $50.00` header cell, leaving Row 1 `Qty.` and `Total` empty.

## 5. Hybrid Reconciliation & Numeric Validation (`hybrid_reconcile.py`)

| Pipeline | Numeric Accuracy | Notes |
| :--- | :---: | :--- |
| **Standalone `PP-OCRv6_small`** | **`0.9259`** (`25/27`) | Highest numeric recall; no token concatenation |
| **`PP-StructureV3` Only** | `0.6296` (`17/27`) | Dropped `$220.00`/`0.00%`/`$220.00` summary + concatenated `5214801` & `9012A/C` |
| **Hybrid (`Structure + Summary Crop`)** | `0.7407` (`20/27`) | Recovered `Sub Total`, `Tax`, `Total`; `5214801` & `9012A/C` remain concatenated in structure text |

- **Financial Math Validation:** `sum(line_totals) = 220.0 == subtotal (220.0) == grand_total (220.0)` (`True`).
- **Flagged Anomaly:** Row 1 `Qty.` (`1`) is missing in both standalone OCR and `PP-StructureV3`, and Row 1 `$50.00` is shifted into the header cell in `PP-StructureV3`.

## 6. Remaining Limitations
- `layout_threshold=0.25` increases inference latency (`48.555s`) and raw layout boxes (`25`), risking overlapping blocks.
- Layout block text concatenation (`5214801`, `9012A/C`) still degrades structure-level numeric token matching compared to standalone `PP-OCRv6_small` (`92.59%`).

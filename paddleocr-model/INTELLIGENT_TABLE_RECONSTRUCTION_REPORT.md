# Intelligent Table Reconstruction Report

## 1. Root Cause of `item_description_acc = 0.25`
- In `bills.jpeg`, `PP-OCRv6_small` missed the narrow `SL.` header token, so the leftmost detected header was `Item Description` (`x1=226`).
- Serial numbers `2`, `3`, and `4` (`x2=206`, strictly left of `Item Description`) were assigned by nearest-center matching into `Item Description` (`"2 Pellentesque id neque ligula"`, etc.), leaving only Row 1 clean (`1/4 = 0.25`).

## 2. Dynamic Reconstruction Improvements (`dynamic_table_reconstruction.py`)
1. **Implicit `sl` Column Inference:** When no `sl` header is detected and no non-`sl` column sits left of `description` (`has_non_sl_left_of_desc=False`), short integer tokens (`^\d{1,3}\.?$`) strictly left of `description["x1"]` infer an implicit `sl` column (`header_inferred=True`) and generate `missing_header_boxes`.
2. **Dynamic Header Recovery:** `recover_missing_header_with_crop` crops the inferred `sl` header box (`[188, 251, 214, 278]`) and runs `PP-OCRv6_small`, recovering `'SL'` at `0.9956` confidence without overwriting original OCR outputs.
3. **Multi-Line Description Merging:** Continuation rows containing only `description` text (no `unit_price`, `line_total`, `quantity`, or `sl`) automatically merge into the previous item's `description`.
4. **Serial-Number Consistency Check:** `serial_validation` tracks `has_serial_column`, `values`, and `missing_rows` (flagging Row 1 `sl=None`).

## 3. Before & After Accuracy (`bills.jpeg`)

| Metric | Before | After |
| :--- | :---: | :---: |
| **Item Description Accuracy** | `0.25` (`1/4`) | **`1.00`** (`4/4`) |
| **Quantity Accuracy** | `1.00` (`4/4`) | **`1.00`** (`4/4`) |
| **Unit Price Accuracy** | `1.00` (`4/4`) | **`1.00`** (`4/4`) |
| **Line Total Accuracy** | `1.00` (`4/4`) | **`1.00`** (`4/4`) |
| **Overall Table Cell Accuracy** | `0.8125` (`81.25%`) | **`1.00`** (`100%`) |
| **Raw / Norm CER** | `0.1957` / `0.1942` | `0.1957` / `0.1942` (preserved) |
| **Raw / Norm WER** | `0.3070` / `0.2982` | `0.3070` / `0.2982` (preserved) |

## 4. Synthetic & Regression Test Results (`test_dynamic_pipeline.py`)
**Ran 5 tests in `4.813s` — ALL PASSED (`OK`):**
- `test_high_res_a4_reordered_columns` (`Qty | Description | Rate | Amount`)
- `test_three_column_table_with_missing_cell_box`
- `test_dynamic_financial_detection_1200x1600`
- `test_missing_sl_header_and_multiline_description` (implicit `SL` + wrapped 2-line description)
- `test_bills_jpeg_dynamic_regression` (`descs=4/4`, `qtys=[1, 3, 2, 1]`, `recovered_hdrs=['SL' @ 0.9956]`)

## 5. Performance & Memory (`evaluate_dynamic_multi_document.py`)
- OCR: `9.647s` (`RSS 484.5 MB`) | Layout: `29.608s` (`RSS 1364.8 MB`) | Table Reconstruction: **`0.001s`** | Extraction + Crop: `0.1857s` | Total: `39.442s`.

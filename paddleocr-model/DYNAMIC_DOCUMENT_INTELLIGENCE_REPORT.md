# Dynamic Document Intelligence Architecture Report

## 1. Hardcoded Rules Audited & Dynamic Replacements

| Previous Hardcoded Dependency | Dynamic Replacement | Module |
| :--- | :--- | :--- |
| Fixed X-pixel column thresholds (`215, 370, 445, 490`) in `hybrid_v2.py` | Header-center nearest-column clustering (`classify_header_token` + `min(columns, key=abs(cx - col_cx))`) | `dynamic_table_reconstruction.py` |
| Fixed `y_tol = 14.0px` row clustering | Median line-height scaled clustering (`max(4.0, 0.75 * median_line_height)`) | `dynamic_document_geometry.py` |
| Fixed `row1_qty` crop `(440, 275, 500, 315)` & `summary_crop` `(380, 495, 580, 645)` | Dynamic missing-cell box interpolation (`[col_x1 - pad_x, row_y1 - pad_y, col_x2 + pad_x, row_y2 + pad_y]`) & semantic neighbor search | `dynamic_table_reconstruction.py`, `dynamic_region_detection.py` |
| Fixed `y_tol = 14.0 / 30.0` label-value association | Height-scaled `find_right_neighbor` (`0.65 * height`) & `find_below_neighbor` (`2.5 * height`) | `dynamic_document_geometry.py` |

## 2. Geometry & Table Algorithms
- **`normalize_tokens` (`dynamic_document_geometry.py`):** Computes `[x1, y1, x2, y2]`, centers `(cx, cy)`, line height, and `[0..1]` resolution-normalized coordinates while preserving original pixels.
- **`reconstruct_table_dynamic` (`dynamic_table_reconstruction.py`):** Scans the top 3 rows for semantic column headers (`sl`, `description`, `unit_price`, `quantity`, `line_total`), supports arbitrary column counts/orders and missing grid lines, and records `missing_cell_boxes` dynamically.
- **`detect_financial_fields_dynamic` (`dynamic_region_detection.py`):** Scans matching financial labels bottom-up to avoid matching table headers (`Total`) and extracts right-aligned values.

## 3. Unit & Regression Test Results (`test_dynamic_pipeline.py`)
**Ran 4 tests in `5.344s` — ALL PASSED (`OK`):**
1. `test_high_res_a4_reordered_columns` (`2480×3508` A4, `Qty | Description | Rate | Amount`): **PASS**
2. `test_three_column_table_with_missing_cell_box` (`1200×1600`, 3 columns, missing Qty cell): **PASS**
3. `test_dynamic_financial_detection_1200x1600` (`Subtotal`, `Discount`, `Total`, `Tax=None`): **PASS**
4. `test_bills_jpeg_dynamic_regression` (`bills.jpeg` live regression + dynamic missing-cell `PP-OCRv6_small` crop recovery): **PASS (`5.343s`)**
   - `business_name = "Brand Name"`, `bill_number = "52148"`, `bill_date = "01 / 02 / 2020"`, `customer_name = "Dwyane Clark"`
   - `subtotal = 220.0`, `tax = 0.0`, `grand_total = 220.0`
   - `quantities = [1, 3, 2, 1]` (**4/4 recovered dynamically**), `unit_prices = [50.0, 20.0, 10.0, 90.0]`, `line_totals = [50.0, 60.0, 20.0, 90.0]`

## 4. Remaining Limitations
- Only `1` genuine document (`bills.jpeg`) is currently available; real-world accuracy across `hospital`, `supermarket`, `restaurant`, and `electricity` bills remains unverified until genuine samples are added.
- Multi-line wrapped item descriptions or tables without any semantic header row require additional fallback heuristics.

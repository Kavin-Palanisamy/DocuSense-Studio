# PP-StructureV3 Evaluation Report (`bills.jpeg`)

## 1. Environment & Model Architecture
- **Hardware:** AMD Ryzen 3 7320U (CPU-only, `7.21 GB` total RAM, `0.69 GB` available before run)
- **Software:** `paddlepaddle==3.3.1`, `paddlex==3.8.0` (`paddlex[ocr]`), `paddleocr==3.8.0`
- **PP-OCRv6 Small Integration:** **Verified compatible.** `PPStructureV3` accepts `text_detection_model_name="PP-OCRv6_small_det"` and `text_recognition_model_name="PP-OCRv6_small_rec"`.
- **Models Loaded:** `PP-DocLayout_plus-L`, `PP-OCRv6_small_det`, `PP-OCRv6_small_rec`, `PP-LCNet_x1_0_table_cls`, `SLANeXt_wired`, `SLANet_plus`, `RT-DETR-L_wired_table_cell_det`, `RT-DETR-L_wireless_table_cell_det`.
- **Disabled Optional Modules (for low-RAM CPU):** `use_doc_orientation_classify=False`, `use_doc_unwarping=False`, `use_textline_orientation=False`, `use_seal_recognition=False`, `use_formula_recognition=False`, `use_chart_recognition=False`, `use_region_detection=False`.

## 2. Performance & Memory Measurements (`bills.jpeg`)

| Metric | Standalone `PP-OCRv6_small` | `PP-StructureV3` + `PP-OCRv6_small` |
| :--- | :---: | :---: |
| **Init Time (s)** | `7.851` | `17.028` |
| **First Inference (s)** | `9.765` | `38.161` |
| **Warm Inference Avg (s)** | **`9.444`** | `29.807` (`30.739s`, `28.875s`) |
| **Process RSS (MB)** | **`395.4`** | `809.3` (from `212.0 MB` baseline) |
| **Numeric Accuracy** | **`0.9259`** (`25/27`) | `0.6296` (`17/27`) |

## 3. Layout & Table Extraction Findings
- **Layout Blocks Detected (`9`):** `header` (`Brand Name TAGLINE SPACE HERE`), `text` (`Invoice to:...`), `paragraph_title` (`INVOICE`), `text` (`Invoice#Date`), `text` (`5214801 / 02 / 2020`), `table`, `text` (`Terms & Conditions...`), `text` (`Payment Info:...`), `footer` (`Phone #| Address | Website`).
- **Table Extraction (`1` HTML table):**
  - Correctly preserved row-column relationships for rows 2–4 (`$20.00 | 3 | $60.00`, `$10.00 | 2 | $20.00`, `$90.00 | 1 | $90.00`).
  - **Row 1 issue:** `$50.00` shifted into the `price $50.00` header cell, leaving Row 1 `Qty.` and `Total` empty.
- **Critical Layout Limitation:**
  - `PP-DocLayout_plus-L` **dropped the right-hand summary region** (`Sub Total: $220.00`, `Tax: 0.00%`, `Total: $220.00`, `Authorised Sign`), and merged `9012A/C` and `5214801 / 02 / 2020`, reducing numeric accuracy from `92.59%` to `62.96%`.
  - The two previously unmatched `"1"` tokens (`SL. 1` and `Qty. 1`) were **not** recovered.

## 4. Saved Outputs
- **Structured JSON:** `outputs/pp_structure_v3/bills_summary.json` & `bills.json`
- **Markdown Output:** `outputs/pp_structure_v3/bills_extracted.md` & `bills.md`
- **Visualizations:** `visualizations/pp_structure_v3/`

## 5. Recommendation
- For **full-text & numeric accuracy** on invoices on this 7.21 GB RAM CPU machine, keep **standalone `PP-OCRv6_small`** (`9.444s`, `395.4 MB`, `92.59%` numeric accuracy) as the primary OCR engine.
- Use **`PP-StructureV3`** selectively only when HTML table structure is needed, and pair it with a fallback/full-image OCR pass so layout filtering never drops summary totals.

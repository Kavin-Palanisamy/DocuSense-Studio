# Performance Optimization Report — PaddleOCR Document Intelligence

**Project Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model`  
**Regression Fixture:** `data/real_bills/medical/bills.jpeg`  
**Environment:** Python 3.11.6, PaddlePaddle 3.3.1 (CPU), PaddleOCR 3.8.0, PaddleX 3.8.0, PyMuPDF (`fitz`)  
**Hardware:** CPU-only inference (AMD Ryzen 3 7320U, ~8 GB system RAM)

---

## 1. Executive Summary

- **Stage Profiling (`profile_pipeline_stages.py` on `bills.jpeg`):**
  - `PPStructureV3.predict` (`ocr_and_layout_inference`) accounts for **~97.8%** of warm inference time (`16.2390s`–`17.0804s` out of `16.6025s`–`17.3545s` total warm inference).
  - All downstream Python post-processing stages (`hybrid_reconciliation`, `table_reconstruction`, `field_extraction`, `financial_validation`) combined take **< 0.02s** (`0.0156s`–`0.0164s`).
  - Lazy targeted OCR initialization (`targeted_ocr_crop_init`) adds `1.4413s` on cold runs when missing headers/cells trigger crop recovery, and `0.2578s`–`0.3466s` for warm crop inference.
- **Original vs. Optimized Pipeline (`bills.jpeg`):**
  - **Cold execution:** `61.683s` (`run_document_intelligence.py`) → `28.469s` (`run_document_intelligence_optimized.py`) (**53.8% faster**).
  - **Warm inference:** `45.551s` → `17.220s` (bench) / `16.6025s`–`17.3545s` (stage profile) (**~62% faster**).
  - **Peak RSS memory:** `1441.6 MB` → `670.3 MB` (CLI) / `649.5 MB` (profile cold) / `564.2 MB` (profile warm) (**~53.5%–60.9% reduction**).
  - **Output Parity:** **100% parity** on `bills.jpeg` (`53` vs `53` OCR lines, `9` vs `9` layout blocks, `4/4` item descriptions, quantities `[1, 3, 2, 1]`, unit prices `[50.0, 20.0, 10.0, 90.0]`, line totals `[50.0, 60.0, 20.0, 90.0]`, subtotal `220.0`, tax `0.0`, grand total `220.0`).
- **Regression Suite:** **35/35** unit & integration tests passed in `114.601s`.

---

## 2. Stage-by-Stage Profiling Breakdown (`outputs/stage_profile.json`)

Measured using `profile_pipeline_stages.py` on `bills.jpeg` with `run_document_intelligence_optimized.py` components:

- **Model Initialization (`struct_init_seconds`):** `7.396s` (`PPStructureV3` with `PP-DocLayout_plus-L`, `PP-OCRv6_small_det`, `PP-OCRv6_small_rec`)

| Processing Stage | Cold Run (s) | Warm Run 1 (s) | Warm Run 2 (s) | Share of Warm Run 1 |
| :--- | ---: | ---: | ---: | ---: |
| `image_inspection` | 0.0127 | 0.0005 | 0.0006 | 0.003% |
| `ocr_and_layout_inference` (`PPStructureV3.predict`) | 19.9996 | 16.2390 | 17.0804 | 97.811% |
| `hybrid_reconciliation` | 0.0139 | 0.0147 | 0.0140 | 0.089% |
| `table_reconstruction` | 0.0013 | 0.0007 | 0.0007 | 0.004% |
| `targeted_ocr_crop_init` | 1.4413 | 0.0000 | 0.0000 | 0.000% |
| `targeted_ocr_recovery` | 1.9421 | 0.3466 | 0.2578 | 2.088% |
| `field_extraction` | 0.0043 | 0.0010 | 0.0009 | 0.006% |
| `financial_validation` | 0.0000 | 0.0000 | 0.0000 | 0.000% |
| **Total Inference (`total_inference`)** | **23.4152** | **16.6025** | **17.3545** | **100.000%** |

- **Memory (RSS):**
  - Cold run RSS: `649.5 MB`
  - Warm run RSS: `564.2 MB`

---

## 3. Original vs. Optimized Pipeline Comparison (`bills.jpeg`)

| Metric | Original (`run_document_intelligence.py`) | Optimized (`run_document_intelligence_optimized.py`) | Change |
| :--- | :--- | :--- | :--- |
| **Cold Total Time** | `61.683s` (`ocr_init=6.595s`, `ocr_infer=11.952s`, `layout_init=8.837s`, `layout_infer=33.271s`, `table+crop=0.319s`, `extract=0.0086s`) | `28.469s` (`init=6.605s`, `single_pass=19.246s`, `table+crop=2.273s`, `extract=0.0065s`) | **-53.8%** (`-33.214s`) |
| **Warm Inference Time** | `45.551s` | `17.220s` (bench) / `16.6025s`–`17.3545s` (profile) | **~-62.2%** |
| **Peak RSS Memory** | `1441.6 MB` | `670.3 MB` (CLI) / `649.5 MB` (cold profile) / `564.2 MB` (warm profile) | **-53.5%** |
| **OCR Line Count & Text Parity** | `53` lines | `53` lines (exact text match: `True`) | **100% Parity** |
| **Layout Blocks** | `9` blocks | `9` blocks (exact labels match: `True`) | **100% Parity** |
| **Extracted General & Financial Fields** | `subtotal=220.0`, `tax=0.0`, `grand_total=220.0` | `subtotal=220.0`, `tax=0.0`, `grand_total=220.0` (exact match) | **100% Parity** |
| **Table Items** | `4/4` descriptions, `qtys=[1, 3, 2, 1]`, `unit_prices=[50.0, 20.0, 10.0, 90.0]`, `line_totals=[50.0, 60.0, 20.0, 90.0]` | `4/4` descriptions, `qtys=[1, 3, 2, 1]`, `unit_prices=[50.0, 20.0, 10.0, 90.0]`, `line_totals=[50.0, 60.0, 20.0, 90.0]` | **100% Parity** |

### Why `PPStructureV3` Internal OCR Could Not Be Reused Directly for Crops
- Investigated whether `PPStructureV3.paddlex_pipeline.overall_ocr_pipeline` could be reused directly for targeted crop recovery (to eliminate the `1.4413s` cold `targeted_ocr_crop_init` overhead).
- Inspection confirmed `hasattr(pl, 'overall_ocr_pipeline')` is `False` (`attrs: []`), so lazy `PaddleOCR(...)` initialization for `ocr_crop` after unloading/completing the main pass cannot be replaced with a direct attribute call. Keeping lazy `ocr_crop` initialization only when missing headers or table cells are detected remains the cleanest supported approach.

---

## 4. Scanned PDF Rendering DPI Benchmark (`benchmark_pdf_dpi.py`)

Tested rendering `bills.jpeg` wrapped as a scanned PDF at `200 DPI` vs `150 DPI`:

| Render DPI | Total Time (s) | Bill Number | Extracted Quantities | Item Count | Grand Total |
| ---: | ---: | :--- | :--- | ---: | ---: |
| **200 DPI** | `40.311s` | `52148` | `[None, None, None, None]` | `4` | `220.0` |
| **150 DPI** | `27.009s` | `52148` | `[1, 3, None, 1]` | `4` | `220.0` |

- `150 DPI` reduced scanned PDF processing time by **33.0%** (`40.311s` → `27.009s`) and recovered 3 of 4 quantities (`[1, 3, None, 1]` vs `[None, None, None, None]` at `200 DPI`).
- `pdf_processor.py` was left unchanged to preserve the existing baseline configuration and PDF regression behavior.

---

## 5. Regression Test Verification

Executed full Python regression suite:
```powershell
.\.venv\Scripts\python.exe -m unittest test_evaluation_metrics.py test_dynamic_pipeline.py test_unified_pipeline.py test_optimized_pipeline.py test_field_extraction_v2.py test_pdf_support.py test_gt_annotation_tool.py -v
```

- **Result:** `Ran 35 tests in 114.601s` — **OK** (0 failures, 0 errors, 0 skipped).
- Covered suites:
  - `test_evaluation_metrics.py` (8 tests)
  - `test_dynamic_pipeline.py` (5 tests, including `bills.jpeg` dynamic regression: `descs=4/4`, `qtys=[1, 3, 2, 1]`, recovered `SL` header at `0.9956` confidence)
  - `test_unified_pipeline.py` (4 tests)
  - `test_optimized_pipeline.py` (5 tests)
  - `test_field_extraction_v2.py` (3 tests)
  - `test_pdf_support.py` (7 tests)
  - `test_gt_annotation_tool.py` (3 tests)

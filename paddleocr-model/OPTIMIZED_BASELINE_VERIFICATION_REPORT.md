# Optimized Baseline Verification Report

## 1. Status: Frozen Preferred English Candidate
- **Manifest:** `outputs/optimization/optimized_baseline_manifest.json`
- **Original Pipeline Preserved:** `run_document_intelligence.py` remains untouched.
- **Preferred Candidate:** `run_document_intelligence_optimized.py` (all **22/22** unit, regression, and end-to-end tests passed in `32.618s`).

## 2. Single-Pass Verification (`run_document_intelligence_optimized.py`)
- Executes **one** full-page pass via `PPStructureV3(use_table_recognition=False)` and reuses `overall_ocr_res` (`PP-OCRv6_small_det` + `PP-OCRv6_small_rec`).
- Immediately unloads `struct_pipe` (`del struct_pipe; gc.collect()`).
- Lazily loads `PP-OCRv6_small` **only** when `missing_cell_boxes` (`quantity`) or `missing_header_boxes` (`sl`) require targeted crop recovery.

## 3. Output Parity (`bills.jpeg`: Baseline vs. Optimized)

| Output Dimension | Parity Result | Details |
| :--- | :---: | :--- |
| **OCR Line Count & Text** | **100% Match** | `53` vs `53` lines; exact text match = `True` |
| **OCR Confidence Scores** | Minor Floating Diff | Exact float equality = `False` (minor numerical differences between standalone vs `PP-StructureV3` `overall_ocr_res`) |
| **Layout Blocks & Labels** | **100% Match** | `9` vs `9` blocks; exact label match = `True` |
| **Extracted General / Financial / Items** | **100% Match** | `Brand Name`, `52148`, `01 / 02 / 2020`, `Dwyane Clark`, `220.0 / 0.0 / 220.0`, `4/4` items (`[1, 3, 2, 1]`) |
| **Financial Validation JSON** | Minor Schema Diff | Both pass `sum_matches_subtotal=True`, `grand_total_formula_valid=True`, `line_items_valid=[True, True, True, True]`; optimized omits `discount`/`tax`/`additional_charges` null keys in `financial_validation.json` |

## 4. Performance & Memory Verification (`bills.jpeg`, 1 Warm-Up + 3 Timed Runs)

| Metric | Original (`run_document_intelligence.py`) | Optimized (`run_document_intelligence_optimized.py`) |
| :--- | :---: | :---: |
| **Cold CLI Execution (s)** | `61.683s` | **`28.469s`** (`init=6.605s`, `pass=19.246s`, `table+crop=2.273s`, `extract=0.0065s`) |
| **Warm Avg (3 runs) (s)** | `45.551s` *(single pass)* | **`17.220s`** (`min=17.011s`, `max=17.456s`) |
| **Peak RSS Memory (MB)** | `1441.6 MB` | **`656.3 MB`** *(bench)* / **`670.3 MB`** *(CLI)* |

## 5. Test Suite Results (`22/22 PASSED`)
- `test_evaluation_metrics.py`: **8/8 passed**
- `test_dynamic_pipeline.py`: **5/5 passed**
- `test_unified_pipeline.py`: **4/4 passed**
- `test_optimized_pipeline.py`: **5/5 passed** (invalid path, unsupported format, empty file, duplicate hash, end-to-end `bills.jpeg` with `SL` + `1` recovery)

## 6. Recommended Execution Command
```powershell
cd C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model
.\.venv\Scripts\python.exe run_document_intelligence_optimized.py --input <path_to_english_bill_image>
```

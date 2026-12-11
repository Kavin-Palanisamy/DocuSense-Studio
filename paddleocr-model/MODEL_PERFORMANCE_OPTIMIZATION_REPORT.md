# Model Performance Optimization Report (`bills.jpeg`)

## 1. Bottlenecks Identified in Baseline (`run_document_intelligence.py`)
1. **Duplicate Full-Page OCR:** Baseline ran standalone `PP-OCRv6_small` (`11.952s`) AND `PP-StructureV3` (`33.271s`), which internally ran `PP-OCRv6_small_det` + `PP-OCRv6_small_rec` a second time (`overall_ocr_res`).
2. **Redundant Wired/Wireless Table Models:** `PP-StructureV3(use_table_recognition=True)` loaded 5 extra models (`PP-LCNet_x1_0_table_cls`, `SLANeXt_wired`, `SLANet_plus`, `RT-DETR-L_wired_table_cell_det`, `RT-DETR-L_wireless_table_cell_det`) even though `reconstruct_table_dynamic` already reconstructs tables more accurately from OCR bounding boxes + `table_bbox`.
3. **Simultaneous Model Residency:** Keeping `ocr_small` in RAM during `PP-StructureV3` pushed peak RSS to `1441.6 MB`.

## 2. Optimizations Implemented (`run_document_intelligence_optimized.py`)
- **Single-Pass OCR + Layout:** Runs `PP-StructureV3(use_table_recognition=False)` once and reads `overall_ocr_res` + `parsing_res_list` (`PP-DocLayout_plus-L` + `PP-OCRv6_small`).
- **Sequential Unloading:** Frees `struct_pipe` (`del struct_pipe; gc.collect()`) before lazily loading `PP-OCRv6_small` only if missing-cell/header crops are needed.
- **Startup Check Bypass:** Sets `PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True` to avoid network hoster checks on cached models.

## 3. Before vs. After Benchmark Comparison (`bills.jpeg`, 1 Warm-Up + 3 Timed Runs)

| Metric | Baseline (`run_document_intelligence.py`) | Optimized (`run_document_intelligence_optimized.py`) | Improvement |
| :--- | :---: | :---: | :---: |
| **Total Cold CLI Time (s)** | `61.683s` | **`27.894s`** *(bench)* / **`30.0s`** *(CLI)* | **~2.0–2.2× faster** |
| **Warm Inference Avg (s)** | `45.551s` *(single pass)* | **`17.220s`** (`17.011s`–`17.456s`) | **2.65× faster** |
| **Peak RSS Memory (MB)** | `1441.6 MB` | **`656.3 MB`** | **-54.5% (-785.3 MB)** |
| **Normalized CER / WER** | `0.1942` / `0.2982` | `0.1942` / `0.2982` | **Preserved (0% loss)** |
| **Table Cell Accuracy** | `100%` (`4/4` items, `[1,3,2,1]`) | **`100%`** (`4/4` items, `[1,3,2,1]`) | **Preserved** |
| **Financial Validation** | `220.0 / 0.0 / 220.0` (Valid) | **`220.0 / 0.0 / 220.0`** (Valid) | **Preserved** |
| **Recovered `SL` Header** | `SL` (`0.9956`) | **`SL`** (`0.9956`) | **Preserved** |

## 4. Regression & Unit Test Verification
- `test_evaluation_metrics.py` + `test_dynamic_pipeline.py` + `test_unified_pipeline.py`: **17/17 passed** (`5.948s`).

## 5. Recommended Configuration
Use **`run_document_intelligence_optimized.py`** for single-document CPU inference on 8 GB RAM machines: it cuts warm inference latency by **2.65×** (`17.220s`) and peak RAM by **54.5%** (`656.3 MB`) with **zero loss** in OCR, table, or financial extraction accuracy.

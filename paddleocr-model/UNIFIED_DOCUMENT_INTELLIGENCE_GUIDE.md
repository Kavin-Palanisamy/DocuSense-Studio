# Unified Document Intelligence Pipeline Guide

## 1. Architecture Overview (`run_document_intelligence.py`)
Single CLI entry point combining the frozen English document intelligence pipeline sequentially for an 8 GB RAM CPU-only system:
1. **Input Validation & Inspection:** Checks existence, non-empty size, supported extensions (`.jpg`, `.jpeg`, `.png`, `.bmp`, `.tiff`, `.tif`, `.webp`), computes SHA-256 hash, detects duplicates via `outputs/unified/hash_registry.json`, and creates a unique run directory.
2. **PP-OCRv6 Small (`PP-OCRv6_small_det` + `PP-OCRv6_small_rec`):** Primary English OCR (`device="cpu"`, `enable_mkldnn=False`).
3. **PP-StructureV3 (`use_table_recognition=True`):** Layout and table boundary detection, then immediately freed (`del struct_pipe; gc.collect()`).
4. **Hybrid V2 Reconciliation:** Maps all standalone OCR lines to layout blocks while preserving `unassigned_region` detections.
5. **Dynamic Table Reconstruction & Targeted Recovery:** Infers implicit `sl` columns, clusters rows/columns dynamically, and runs `PP-OCRv6_small` on dynamically computed `missing_cell_boxes` (`quantity`) and `missing_header_boxes` (`sl`).
6. **Information Extraction & Financial Validation:** Extracts general/financial/item fields with provenance, then checks `qty × unit_price == line_total`, `sum(line_totals) == subtotal`, and `subtotal - discount + tax + additional_charges == grand_total`.

## 2. Command-Line Usage
```powershell
cd C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model
.\.venv\Scripts\python.exe run_document_intelligence.py --input data/real_bills/medical/bills.jpeg
```
Optional flag: `--output-root outputs/unified`

## 3. Output Structure (`outputs/unified/<stem>_<timestamp>_<sha8>/`)
- `original_metadata.json` — File size, SHA-256, duplicate status, dimensions, timestamp
- `ocr_results.json` — Full `PP-OCRv6_small` lines, confidences, and bounding boxes
- `layout_results.json` — `PP-StructureV3` layout blocks
- `table_results.json` — Original `PP-StructureV3` HTML tables, dynamic table, recovered cells/headers
- `reconciled_results.json` — Hybrid V2 reconciled lines (preserving `unassigned_region`)
- `extracted_bill.json` — Structured classification, general, financial, and item fields
- `field_evidence.json` — Provenance, bounding boxes, and OCR confidence per field
- `financial_validation.json` — Line-item and document-total arithmetic checks
- `processing_metrics.json` — Per-stage timing and RSS memory
- `final_report.md` — Human-readable summary

## 4. Regression & Performance (`bills.jpeg`)
- **OCR:** Init `6.595s` | Inference `11.952s` | RSS `484.9 MB`
- **Layout:** Init `8.837s` | Inference `33.271s` | RSS `1441.6 MB`
- **Table + Recovery:** `0.319s` | **Extraction + Validation:** `0.0086s`
- **Total Time:** `61.683s`
- **Extracted Results:** `4/4` items, `quantities=[1, 3, 2, 1]`, `subtotal=220.0`, `tax=0.0`, `grand_total=220.0`, `line_items_valid=[True, True, True, True]`.

## 5. Limitations
- English-only (`PP-OCRv6_small`); non-English scripts are out of scope for this pipeline.
- Independent real-world generalization across `hospital`, `medical`, `supermarket`, `restaurant`, and `electricity` remains unverified until genuine unseen English documents are added.

"""Optimized Unified English Document Intelligence CLI Pipeline (Images & Multi-Page PDFs)."""
import argparse
import gc
import hashlib
import json
import os
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path
import psutil
from PIL import Image
from paddleocr import PaddleOCR, PPStructureV3

os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"

from dynamic_document_geometry import normalize_tokens
from dynamic_region_detection import (
    detect_financial_fields_dynamic,
    detect_general_fields_dynamic,
    parse_number,
    recover_missing_cell_with_crop,
)
from dynamic_table_reconstruction import recover_missing_header_with_crop, reconstruct_table_dynamic
from category_extractors import extract_by_category
from document_classifier import classify_document_v2
from hybrid_v2 import bbox_center, point_in_box
from pdf_processor import DEFAULT_MAX_PDF_PAGES, validate_and_render_pdf
from run_document_intelligence import register_hash_and_make_outdir

SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp", ".pdf"}


def validate_media_input(input_path: Path) -> tuple[bool, int, int, str, str]:
    if not input_path.exists() or not input_path.is_file():
        raise FileNotFoundError(f"Input file not found: {input_path}")
    if input_path.stat().st_size == 0:
        raise ValueError(f"Input file is empty: {input_path}")
    ext = input_path.suffix.lower()
    if ext not in SUPPORTED_EXTS:
        raise ValueError(f"Unsupported format '{ext}'. Supported: {sorted(SUPPORTED_EXTS)}")
    sha256 = hashlib.sha256(input_path.read_bytes()).hexdigest()
    if ext == ".pdf":
        return True, 0, 0, "PDF", sha256
    with Image.open(input_path) as im:
        width, height = im.size
        img_mode = im.mode
    return False, width, height, img_mode, sha256


def run_optimized_pipeline(
    input_path: Path,
    output_root: Path = Path("outputs/unified_optimized"),
    max_pdf_pages: int = DEFAULT_MAX_PDF_PAGES,
) -> Path:
    t_total_start = time.perf_counter()
    proc = psutil.Process(os.getpid())

    is_pdf, width, height, img_mode, sha256 = validate_media_input(input_path)
    run_dir, is_duplicate, prev_dir = register_hash_and_make_outdir(output_root, input_path.stem, sha256)

    temp_pdf_dir = run_dir / "_pdf_pages"
    page_entries: list[tuple[int, Path, int, int]] = []

    try:
        if is_pdf:
            page_count, rendered_paths = validate_and_render_pdf(
                input_path, temp_pdf_dir, max_pages=max_pdf_pages
            )
            for idx, p_path in enumerate(rendered_paths, start=1):
                with Image.open(p_path) as pim:
                    pw, ph = pim.size
                page_entries.append((idx, p_path, pw, ph))
        else:
            page_count = 1
            page_entries.append((1, input_path, width, height))

        metadata = {
            "input_path": str(input_path),
            "file_name": input_path.name,
            "file_size_bytes": input_path.stat().st_size,
            "sha256": sha256,
            "is_duplicate": is_duplicate,
            "previous_run_dir": prev_dir,
            "is_pdf": is_pdf,
            "page_count": page_count,
            "image_width": page_entries[0][2],
            "image_height": page_entries[0][3],
            "image_mode": img_mode,
            "pipeline_variant": "optimized_single_pass",
            "timestamp": datetime.now().isoformat(),
        }
        (run_dir / "original_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

        # Single-pass PP-StructureV3 loaded once and executed sequentially per page
        t0 = time.perf_counter()
        struct_pipe = PPStructureV3(
            device="cpu",
            enable_mkldnn=False,
            text_detection_model_name="PP-OCRv6_small_det",
            text_recognition_model_name="PP-OCRv6_small_rec",
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            use_seal_recognition=False,
            use_formula_recognition=False,
            use_chart_recognition=False,
            use_region_detection=False,
            use_table_recognition=False,
        )
        init_s = time.perf_counter() - t0

        t1 = time.perf_counter()
        all_ocr_lines: list[dict] = []
        all_layout_blocks: list[dict] = []
        per_page_data: list[dict] = []

        for page_num, img_p, pw, ph in page_entries:
            struct_raw = list(struct_pipe.predict(str(img_p)))
            page_ocr_lines: list[dict] = []
            page_layout_blocks: list[dict] = []

            for res in struct_raw:
                rd = res.json if hasattr(res, "json") else {}
                payload = rd.get("res", rd) if isinstance(rd, dict) else {}

                for blk in payload.get("parsing_res_list", []):
                    blk_entry = {
                        "page_number": page_num,
                        "label": blk.get("block_label"),
                        "bbox": blk.get("block_bbox"),
                        "content": blk.get("block_content"),
                    }
                    page_layout_blocks.append(blk_entry)
                    all_layout_blocks.append(blk_entry)

                overall = payload.get("overall_ocr_res", {})
                texts = overall.get("rec_texts", [])
                scores = overall.get("rec_scores", [])
                polys = overall.get("dt_polys", [])
                for i, txt in enumerate(texts):
                    line_entry = {
                        "page_number": page_num,
                        "reading_order": len(all_ocr_lines) + 1,
                        "text": txt,
                        "confidence": round(float(scores[i]), 4) if i < len(scores) else None,
                        "bounding_box": polys[i].tolist() if hasattr(polys[i], "tolist") else (polys[i] if i < len(polys) else []),
                    }
                    page_ocr_lines.append(line_entry)
                    all_ocr_lines.append(line_entry)

            per_page_data.append({
                "page_number": page_num,
                "image_path": img_p,
                "width": pw,
                "height": ph,
                "ocr_lines": page_ocr_lines,
                "layout_blocks": page_layout_blocks,
            })

        infer_s = time.perf_counter() - t1
        rss_after_struct = round(proc.memory_info().rss / (1024 * 1024), 1)
        del struct_pipe
        gc.collect()

        (run_dir / "ocr_results.json").write_text(json.dumps({"page_count": page_count, "lines": all_ocr_lines}, indent=2), encoding="utf-8")
        (run_dir / "layout_results.json").write_text(json.dumps({"page_count": page_count, "blocks": all_layout_blocks}, indent=2), encoding="utf-8")

        # Hybrid reconciliation
        reconciled_lines = []
        unassigned_count = 0
        for pdata in per_page_data:
            for line in pdata["ocr_lines"]:
                poly = line.get("bounding_box", [])
                cx, cy = bbox_center(poly) if poly else (0.0, 0.0)
                matched_label = "unassigned_region"
                for blk in pdata["layout_blocks"]:
                    if blk.get("bbox") and point_in_box(cx, cy, blk["bbox"], pad=4.0):
                        matched_label = blk["label"]
                        break
                if matched_label == "unassigned_region":
                    unassigned_count += 1
                reconciled_lines.append({**line, "layout_region": matched_label, "source": "PP-StructureV3_overall_ocr_res"})

        (run_dir / "reconciled_results.json").write_text(
            json.dumps({"reconciled_lines": reconciled_lines, "unassigned_preserved": unassigned_count}, indent=2),
            encoding="utf-8",
        )

        # Dynamic Table Reconstruction & Extraction per page
        t2 = time.perf_counter()
        all_tables = []
        recovered_cells = []
        recovered_headers = []
        extracted_items = []
        item_evidence = []
        ocr_crop = None

        merged_general: dict[str, dict] = {}
        merged_financial: dict[str, dict] = {}
        all_normalized_tokens: list[dict] = []

        # Map (page_number, reading_order) -> layout_region from reconciled_lines
        region_lookup = {
            (rl["page_number"], rl["reading_order"]): rl.get("layout_region", "unassigned_region")
            for rl in reconciled_lines
        }

        for pdata in per_page_data:
            pnum = pdata["page_number"]
            tokens = normalize_tokens(pdata["ocr_lines"], pdata["width"], pdata["height"])
            for t in tokens:
                t["layout_region"] = region_lookup.get((pnum, t.get("reading_order")), "unassigned_region")
            all_normalized_tokens.extend(tokens)
            table_bbox = next((b["bbox"] for b in pdata["layout_blocks"] if b.get("label") == "table"), None)
            table_res = reconstruct_table_dynamic(tokens, table_bbox=table_bbox)

            needs_crop_ocr = bool(
                [m for m in table_res.get("missing_cell_boxes", []) if m["role"] == "quantity"]
                or table_res.get("missing_header_boxes", [])
            )
            if needs_crop_ocr and ocr_crop is None:
                ocr_crop = PaddleOCR(
                    lang="en",
                    device="cpu",
                    enable_mkldnn=False,
                    text_detection_model_name="PP-OCRv6_small_det",
                    text_recognition_model_name="PP-OCRv6_small_rec",
                    use_doc_orientation_classify=False,
                    use_doc_unwarping=False,
                    use_textline_orientation=False,
                )

            if ocr_crop is not None:
                for miss in table_res.get("missing_cell_boxes", []):
                    if miss["role"] == "quantity":
                        rec = recover_missing_cell_with_crop(pdata["image_path"], miss["crop_box"], ocr_crop, use_adaptive_thresh=True)
                        if rec and rec["text"].isdigit():
                            table_res["rows"][miss["row"] - 1]["cells"]["quantity"] = rec
                            recovered_cells.append({"page_number": pnum, "row": miss["row"], **rec})
                for mh in table_res.get("missing_header_boxes", []):
                    rec_h = recover_missing_header_with_crop(pdata["image_path"], mh["crop_box"], ocr_crop)
                    if rec_h:
                        recovered_headers.append({"page_number": pnum, "role": mh["role"], **rec_h})

            all_tables.append({"page_number": pnum, **table_res})

            for r in table_res.get("rows", []):
                c = r["cells"]
                qty_txt = c.get("quantity", {}).get("text")
                qty_val = int(qty_txt) if qty_txt and qty_txt.isdigit() else None
                price_val = parse_number(c.get("unit_price", {}).get("text"))
                tot_val = parse_number(c.get("line_total", {}).get("text"))
                math_ok = (
                    qty_val is not None and price_val is not None and tot_val is not None
                    and abs(qty_val * price_val - tot_val) < 1e-6
                )
                row_idx_global = len(extracted_items) + 1
                extracted_items.append({
                    "page_number": pnum,
                    "row": row_idx_global,
                    "sl": c.get("sl", {}).get("text"),
                    "description": c.get("description", {}).get("text"),
                    "quantity": qty_val,
                    "unit_price": price_val,
                    "line_total": tot_val,
                    "math_valid": math_ok,
                })
                row_ev = {"page_number": pnum, "row": row_idx_global, "cells": {}}
                for role in ("sl", "description", "quantity", "unit_price", "line_total"):
                    cell = c.get(role, {})
                    row_ev["cells"][role] = {
                        "raw_text": cell.get("text"),
                        "confidence": cell.get("confidence"),
                        "bbox": cell.get("bbox") or cell.get("crop_box"),
                        "source": cell.get("source", "PP-StructureV3_overall_ocr_res"),
                        "source_tokens": cell.get("source_tokens"),
                    }
                item_evidence.append(row_ev)

            p_gen = detect_general_fields_dynamic(tokens, pdata["layout_blocks"])
            for k, v in p_gen.items():
                if k not in merged_general or (merged_general[k]["value"] is None and v["value"] is not None):
                    merged_general[k] = {**v, "source_page": pnum}

            p_fin = detect_financial_fields_dynamic(tokens)
            for k, v in p_fin.items():
                # For multi-page bills, later pages override earlier subtotals/totals rather than summing blindly
                if k not in merged_financial or v["value"] is not None:
                    merged_financial[k] = {**v, "source_page": pnum}

        if ocr_crop is not None:
            del ocr_crop
            gc.collect()

        table_rec_s = time.perf_counter() - t2
        (run_dir / "table_results.json").write_text(
            json.dumps(
                {
                    "page_count": page_count,
                    "dynamic_tables": all_tables,
                    "dynamic_table": all_tables[0] if all_tables else {},
                    "recovered_cells": recovered_cells,
                    "recovered_headers": recovered_headers,
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        # Consolidated Extraction & Financial Validation
        t3 = time.perf_counter()
        general_values = {k: v["value"] for k, v in merged_general.items()}
        financial_values = {k: v["value"] for k, v in merged_financial.items()}
        classification = classify_document_v2(
            lines=reconciled_lines,
            general_fields=general_values,
            financial_fields=financial_values,
            tables=all_tables,
            layout_blocks=all_layout_blocks,
        )
        category_res = extract_by_category(
            classification=classification,
            tokens=all_normalized_tokens,
            layout_blocks=all_layout_blocks,
            items=extracted_items,
            item_evidence=item_evidence,
        )

        extracted_bill = {
            "page_count": page_count,
            "classification": classification,
            "general": general_values,
            "financial": financial_values,
            "items": extracted_items,
            "category_extraction": {
                "extractor_category": category_res["extractor_category"],
                "fields": category_res["fields"],
                "items": category_res["items"],
                "validation": category_res["validation"],
            },
        }
        (run_dir / "extracted_bill.json").write_text(json.dumps(extracted_bill, indent=2), encoding="utf-8")
        (run_dir / "category_extraction.json").write_text(json.dumps(category_res, indent=2), encoding="utf-8")
        (run_dir / "field_evidence.json").write_text(
            json.dumps(
                {
                    "general": merged_general,
                    "financial": merged_financial,
                    "items": item_evidence,
                    "category_evidence": category_res["evidence"],
                    "recovered_headers": recovered_headers,
                    "recovered_cells": recovered_cells,
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        sum_lines = round(sum(i["line_total"] for i in extracted_items if i["line_total"] is not None), 2)
        sub_v = merged_financial["subtotal"]["value"]
        disc_v = merged_financial["discount"]["value"] or 0.0
        tax_v = merged_financial["tax"]["value"] or 0.0
        add_v = merged_financial["additional_charges"]["value"] or 0.0
        tot_v = merged_financial["grand_total"]["value"]

        all_line_items_valid = all(i["math_valid"] for i in extracted_items) if extracted_items else True
        sum_matches_subtotal = sub_v is not None and abs(sum_lines - sub_v) < 1e-6
        if sub_v is not None:
            grand_total_formula_valid = (
                tot_v is not None and abs((sub_v - disc_v + tax_v + add_v) - tot_v) < 1e-6
            )
            totals_consistent = sum_matches_subtotal and grand_total_formula_valid
        else:
            grand_total_formula_valid = (
                tot_v is not None and abs((sum_lines - disc_v + tax_v + add_v) - tot_v) < 1e-6
            )
            totals_consistent = grand_total_formula_valid

        discrepancies: list[str] = []
        for item in extracted_items:
            if not item["math_valid"]:
                missing_cols = [
                    col for col in ("quantity", "unit_price", "line_total")
                    if item[col] is None
                ]
                if missing_cols:
                    discrepancies.append(f"Row {item['row']} missing {', '.join(missing_cols)}.")
                else:
                    expected_lt = round(item["quantity"] * item["unit_price"], 2)
                    discrepancies.append(
                        f"Row {item['row']} arithmetic mismatch: {item['quantity']} x {item['unit_price']} = {expected_lt}, printed {item['line_total']}."
                    )

        if sub_v is not None and not sum_matches_subtotal:
            discrepancies.append(f"Line item sum ({sum_lines}) differs from printed subtotal ({sub_v}) by {round(sub_v - sum_lines, 2)}.")
        if sub_v is None and tot_v is not None and not grand_total_formula_valid:
            discrepancies.append(f"Line item sum ({sum_lines}) plus adjustments differs from printed grand total ({tot_v}) by {round(tot_v - (sum_lines - disc_v + tax_v + add_v), 2)}.")
        if sub_v is not None and tot_v is not None and not grand_total_formula_valid:
            discrepancies.append("Subtotal - Discount + Tax + Additional Charges does not equal printed grand total.")

        fin_val = {
            "financial_validation_status": "passed" if (all_line_items_valid and totals_consistent) else "needs_review",
            "line_items_valid": [i["math_valid"] for i in extracted_items],
            "all_line_items_valid": all_line_items_valid,
            "sum_of_line_totals": sum_lines,
            "subtotal": sub_v,
            "discount": merged_financial["discount"]["value"],
            "tax": merged_financial["tax"]["value"],
            "additional_charges": merged_financial["additional_charges"]["value"],
            "grand_total": tot_v,
            "difference_subtotal_minus_line_sum": round(sub_v - sum_lines, 2) if sub_v is not None else None,
            "difference_total_minus_line_sum": round(tot_v - sum_lines, 2) if tot_v is not None else None,
            "sum_matches_subtotal": sum_matches_subtotal,
            "grand_total_formula_valid": grand_total_formula_valid,
            "discrepancies": discrepancies,
        }
        (run_dir / "financial_validation.json").write_text(json.dumps(fin_val, indent=2), encoding="utf-8")
        extract_s = time.perf_counter() - t3

        total_s = time.perf_counter() - t_total_start
        metrics = {
            "status": "succeeded",
            "page_count": page_count,
            "init_seconds": round(init_s, 3),
            "single_pass_ocr_layout_seconds": round(infer_s, 3),
            "table_reconstruction_and_crop_seconds": round(table_rec_s, 3),
            "information_extraction_seconds": round(extract_s, 4),
            "total_processing_seconds": round(total_s, 3),
            "peak_rss_mb": rss_after_struct,
        }
        (run_dir / "processing_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

        md = (
            f"# Optimized Document Intelligence Report: {input_path.name}\n\n"
            f"- **Status:** `succeeded` | **Pages:** {page_count}\n"
            f"- **Predicted Category:** `{classification['predicted_category']}`\n"
            f"- **Subtotal / Grand Total:** {sub_v} / {tot_v}\n"
            f"- **Items Extracted:** {len(extracted_items)} | **Validation:** `{fin_val['financial_validation_status']}`\n"
            f"- **Total Time:** {metrics['total_processing_seconds']}s | **Peak RSS:** {rss_after_struct} MB\n"
        )
        (run_dir / "final_report.md").write_text(md, encoding="utf-8")
        return run_dir
    finally:
        if temp_pdf_dir.exists():
            shutil.rmtree(temp_pdf_dir, ignore_errors=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Optimized Unified English Document Intelligence Pipeline")
    parser.add_argument("--input", required=True, help="Path to input document image or PDF")
    parser.add_argument("--output-root", default="outputs/unified_optimized", help="Root directory for run outputs")
    parser.add_argument("--max-pdf-pages", type=int, default=DEFAULT_MAX_PDF_PAGES, help="Max PDF pages allowed")
    args = parser.parse_args()
    try:
        out_dir = run_optimized_pipeline(Path(args.input), Path(args.output_root), max_pdf_pages=args.max_pdf_pages)
        print(f"SUCCESS: Output saved to {out_dir}")
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

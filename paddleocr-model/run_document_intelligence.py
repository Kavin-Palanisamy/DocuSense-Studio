"""Unified English Document Intelligence CLI Pipeline."""
import argparse
import gc
import hashlib
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path
import psutil
from PIL import Image
from paddleocr import PaddleOCR, PPStructureV3

from dynamic_document_geometry import normalize_tokens
from dynamic_region_detection import (
    detect_financial_fields_dynamic,
    detect_general_fields_dynamic,
    parse_number,
    recover_missing_cell_with_crop,
)
from dynamic_table_reconstruction import (
    recover_missing_header_with_crop,
    reconstruct_table_dynamic,
)
from extract_bill_info import classify_document
from hybrid_v2 import bbox_center, point_in_box

SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"}


def validate_input(input_path: Path) -> tuple[int, int, str, str]:
    if not input_path.exists() or not input_path.is_file():
        raise FileNotFoundError(f"Input file not found: {input_path}")
    if input_path.stat().st_size == 0:
        raise ValueError(f"Input file is empty: {input_path}")
    if input_path.suffix.lower() not in SUPPORTED_EXTS:
        raise ValueError(
            f"Unsupported image format '{input_path.suffix}'. Supported: {sorted(SUPPORTED_EXTS)}"
        )
    sha256 = hashlib.sha256(input_path.read_bytes()).hexdigest()
    with Image.open(input_path) as im:
        width, height = im.size
        img_mode = im.mode
    return width, height, img_mode, sha256


def register_hash_and_make_outdir(output_root: Path, stem: str, sha256: str) -> tuple[Path, bool, str | None]:
    output_root.mkdir(parents=True, exist_ok=True)
    registry_path = output_root / "hash_registry.json"
    registry: dict[str, str] = {}
    if registry_path.exists():
        try:
            registry = json.loads(registry_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            registry = {}

    is_duplicate = sha256 in registry
    prev_dir = registry.get(sha256)

    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    run_dir = output_root / f"{stem}_{ts}_{sha256[:8]}"
    run_dir.mkdir(parents=True, exist_ok=True)

    if not is_duplicate:
        registry[sha256] = str(run_dir)
        registry_path.write_text(json.dumps(registry, indent=2), encoding="utf-8")

    return run_dir, is_duplicate, prev_dir


def run_pipeline(input_path: Path, output_root: Path = Path("outputs/unified")) -> Path:
    t_total_start = time.perf_counter()
    proc = psutil.Process(os.getpid())

    # 1 & 2. Input validation & image inspection
    width, height, img_mode, sha256 = validate_input(input_path)
    run_dir, is_duplicate, prev_dir = register_hash_and_make_outdir(output_root, input_path.stem, sha256)

    metadata = {
        "input_path": str(input_path),
        "file_name": input_path.name,
        "file_size_bytes": input_path.stat().st_size,
        "sha256": sha256,
        "is_duplicate": is_duplicate,
        "previous_run_dir": prev_dir,
        "image_width": width,
        "image_height": height,
        "image_mode": img_mode,
        "timestamp": datetime.now().isoformat(),
    }
    (run_dir / "original_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    # 3. PP-OCRv6 Small inference
    t0 = time.perf_counter()
    ocr_small = PaddleOCR(
        lang="en",
        device="cpu",
        enable_mkldnn=False,
        text_detection_model_name="PP-OCRv6_small_det",
        text_recognition_model_name="PP-OCRv6_small_rec",
        use_doc_orientation_classify=False,
        use_doc_unwarping=False,
        use_textline_orientation=False,
    )
    ocr_init_s = time.perf_counter() - t0

    t1 = time.perf_counter()
    ocr_raw = ocr_small.predict(str(input_path))
    ocr_infer_s = time.perf_counter() - t1

    ocr_lines = []
    for res in ocr_raw:
        rd = res.json if hasattr(res, "json") else {}
        payload = rd.get("res", rd) if isinstance(rd, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        polys = payload.get("dt_polys", [])
        for i, txt in enumerate(texts):
            ocr_lines.append({
                "reading_order": len(ocr_lines) + 1,
                "text": txt,
                "confidence": round(float(scores[i]), 4) if i < len(scores) else None,
                "bounding_box": polys[i].tolist() if hasattr(polys[i], "tolist") else (polys[i] if i < len(polys) else []),
            })

    rss_after_ocr = round(proc.memory_info().rss / (1024 * 1024), 1)
    (run_dir / "ocr_results.json").write_text(json.dumps({"lines": ocr_lines}, indent=2), encoding="utf-8")

    # 4. PP-StructureV3 layout & table extraction (sequential)
    t2 = time.perf_counter()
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
        use_table_recognition=True,
    )
    layout_init_s = time.perf_counter() - t2

    t3 = time.perf_counter()
    struct_raw = list(struct_pipe.predict(str(input_path)))
    layout_infer_s = time.perf_counter() - t3

    layout_blocks = []
    raw_tables = []
    for res in struct_raw:
        rd = res.json if hasattr(res, "json") else {}
        payload = rd.get("res", rd) if isinstance(rd, dict) else {}
        for blk in payload.get("parsing_res_list", []):
            layout_blocks.append({
                "label": blk.get("block_label"),
                "bbox": blk.get("block_bbox"),
                "content": blk.get("block_content"),
            })
        raw_tables.extend(payload.get("table_res_list", []))

    rss_after_layout = round(proc.memory_info().rss / (1024 * 1024), 1)
    del struct_pipe
    gc.collect()

    (run_dir / "layout_results.json").write_text(json.dumps({"blocks": layout_blocks}, indent=2), encoding="utf-8")

    # 5. Hybrid V2 reconciliation
    reconciled_lines = []
    unassigned_count = 0
    for line in ocr_lines:
        poly = line.get("bounding_box", [])
        cx, cy = bbox_center(poly) if poly else (0.0, 0.0)
        matched_label = "unassigned_region"
        for blk in layout_blocks:
            if blk.get("bbox") and point_in_box(cx, cy, blk["bbox"], pad=4.0):
                matched_label = blk["label"]
                break
        if matched_label == "unassigned_region":
            unassigned_count += 1
        reconciled_lines.append({**line, "layout_region": matched_label, "source": "PP-OCRv6_small"})

    (run_dir / "reconciled_results.json").write_text(
        json.dumps({"reconciled_lines": reconciled_lines, "unassigned_preserved": unassigned_count}, indent=2),
        encoding="utf-8",
    )

    # 6 & 7. Dynamic Table Reconstruction & Targeted Recovery
    t4 = time.perf_counter()
    tokens = normalize_tokens(ocr_lines, width, height)
    table_bbox = next((b["bbox"] for b in layout_blocks if b.get("label") == "table"), None)
    table_res = reconstruct_table_dynamic(tokens, table_bbox=table_bbox)

    recovered_cells = []
    for miss in table_res.get("missing_cell_boxes", []):
        if miss["role"] == "quantity":
            rec = recover_missing_cell_with_crop(input_path, miss["crop_box"], ocr_small, use_adaptive_thresh=True)
            if rec and rec["text"].isdigit():
                table_res["rows"][miss["row"] - 1]["cells"]["quantity"] = rec
                recovered_cells.append({"row": miss["row"], **rec})

    recovered_headers = []
    for mh in table_res.get("missing_header_boxes", []):
        rec_h = recover_missing_header_with_crop(input_path, mh["crop_box"], ocr_small)
        if rec_h:
            recovered_headers.append({"role": mh["role"], **rec_h})

    table_rec_s = time.perf_counter() - t4
    del ocr_small
    gc.collect()

    (run_dir / "table_results.json").write_text(
        json.dumps(
            {
                "pp_structure_v3_tables": raw_tables,
                "dynamic_table": table_res,
                "recovered_cells": recovered_cells,
                "recovered_headers": recovered_headers,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # 8. Bill Information Extraction
    t5 = time.perf_counter()
    classification = classify_document(reconciled_lines)
    general = detect_general_fields_dynamic(tokens, layout_blocks)
    financial = detect_financial_fields_dynamic(tokens)

    extracted_items = []
    for r in table_res.get("rows", []):
        c = r["cells"]
        sl_txt = c.get("sl", {}).get("text")
        desc_txt = c.get("description", {}).get("text")
        qty_txt = c.get("quantity", {}).get("text")
        price_txt = c.get("unit_price", {}).get("text")
        tot_txt = c.get("line_total", {}).get("text")

        qty_val = int(qty_txt) if qty_txt and qty_txt.isdigit() else None
        price_val = parse_number(price_txt)
        tot_val = parse_number(tot_txt)
        math_ok = (
            qty_val is not None and price_val is not None and tot_val is not None
            and abs(qty_val * price_val - tot_val) < 1e-6
        )
        extracted_items.append({
            "row": r["row_index"],
            "sl": sl_txt,
            "description": desc_txt,
            "quantity": qty_val,
            "unit_price": price_val,
            "line_total": tot_val,
            "math_valid": math_ok,
        })

    extracted_bill = {
        "classification": classification,
        "general": {k: v["value"] for k, v in general.items()},
        "financial": {k: v["value"] for k, v in financial.items()},
        "items": extracted_items,
    }
    (run_dir / "extracted_bill.json").write_text(json.dumps(extracted_bill, indent=2), encoding="utf-8")

    field_evidence = {"general": general, "financial": financial, "recovered_headers": recovered_headers, "recovered_cells": recovered_cells}
    (run_dir / "field_evidence.json").write_text(json.dumps(field_evidence, indent=2), encoding="utf-8")

    # 9. Financial Validation
    sum_lines = round(sum(i["line_total"] for i in extracted_items if i["line_total"] is not None), 2)
    sub_v = financial["subtotal"]["value"]
    disc_v = financial["discount"]["value"] or 0.0
    tax_v = financial["tax"]["value"] or 0.0
    add_v = financial["additional_charges"]["value"] or 0.0
    tot_v = financial["grand_total"]["value"]

    fin_val = {
        "line_items_valid": [i["math_valid"] for i in extracted_items],
        "sum_of_line_totals": sum_lines,
        "subtotal": sub_v,
        "discount": financial["discount"]["value"],
        "tax": financial["tax"]["value"],
        "additional_charges": financial["additional_charges"]["value"],
        "grand_total": tot_v,
        "sum_matches_subtotal": sub_v is not None and abs(sum_lines - sub_v) < 1e-6,
        "grand_total_formula_valid": (
            sub_v is not None and tot_v is not None
            and abs((sub_v - disc_v + tax_v + add_v) - tot_v) < 1e-6
        ),
    }
    (run_dir / "financial_validation.json").write_text(json.dumps(fin_val, indent=2), encoding="utf-8")
    extract_s = time.perf_counter() - t5

    total_s = time.perf_counter() - t_total_start
    metrics = {
        "status": "succeeded",
        "ocr_init_seconds": round(ocr_init_s, 3),
        "ocr_inference_seconds": round(ocr_infer_s, 3),
        "layout_init_seconds": round(layout_init_s, 3),
        "layout_inference_seconds": round(layout_infer_s, 3),
        "table_reconstruction_seconds": round(table_rec_s, 3),
        "information_extraction_seconds": round(extract_s, 4),
        "total_processing_seconds": round(total_s, 3),
        "memory_rss_mb": {"after_ocr": rss_after_ocr, "after_layout": rss_after_layout},
    }
    (run_dir / "processing_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    # 10. Final Markdown Report
    md = (
        f"# Document Intelligence Report: {input_path.name}\n\n"
        f"- **Status:** `succeeded`\n"
        f"- **Predicted Category:** `{classification['predicted_category']}`\n"
        f"- **Business Name:** {general['business_name']['value']}\n"
        f"- **Bill # / Date:** {general['bill_number']['value']} / {general['bill_date']['value']}\n"
        f"- **Subtotal / Tax / Grand Total:** {sub_v} / {financial['tax']['value']} / {tot_v}\n"
        f"- **Items Extracted:** {len(extracted_items)} | **Line Math Valid:** {fin_val['line_items_valid']}\n"
        f"- **Total Time:** {metrics['total_processing_seconds']}s | **Peak RSS:** {rss_after_layout} MB\n"
    )
    (run_dir / "final_report.md").write_text(md, encoding="utf-8")
    return run_dir


def main() -> int:
    parser = argparse.ArgumentParser(description="Unified English Document Intelligence Pipeline")
    parser.add_argument("--input", required=True, help="Path to input document image")
    parser.add_argument("--output-root", default="outputs/unified", help="Root directory for run outputs")
    args = parser.parse_args()

    try:
        out_dir = run_pipeline(Path(args.input), Path(args.output_root))
        print(f"SUCCESS: Output saved to {out_dir}")
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

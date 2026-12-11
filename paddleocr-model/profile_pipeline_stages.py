"""Detailed stage-by-stage profiler for run_document_intelligence_optimized.py on bills.jpeg."""
import gc
import json
import os
import time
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
from extract_bill_info import classify_document
from hybrid_v2 import bbox_center, point_in_box

BILL_PATH = Path("data/real_bills/medical/bills.jpeg")


def profile_once(struct_pipe: PPStructureV3, ocr_crop: PaddleOCR | None, cold_crop_init: bool) -> dict:
    timings: dict[str, float] = {}

    t0 = time.perf_counter()
    with Image.open(BILL_PATH) as im:
        width, height = im.size
    timings["image_inspection"] = time.perf_counter() - t0

    t1 = time.perf_counter()
    struct_raw = list(struct_pipe.predict(str(BILL_PATH)))
    timings["ocr_and_layout_inference"] = time.perf_counter() - t1

    t2 = time.perf_counter()
    ocr_lines = []
    layout_blocks = []
    for res in struct_raw:
        rd = res.json if hasattr(res, "json") else {}
        payload = rd.get("res", rd) if isinstance(rd, dict) else {}
        for blk in payload.get("parsing_res_list", []):
            layout_blocks.append({"label": blk.get("block_label"), "bbox": blk.get("block_bbox")})
        overall = payload.get("overall_ocr_res", {})
        texts = overall.get("rec_texts", [])
        scores = overall.get("rec_scores", [])
        polys = overall.get("dt_polys", [])
        for i, txt in enumerate(texts):
            ocr_lines.append({
                "reading_order": len(ocr_lines) + 1,
                "text": txt,
                "confidence": round(float(scores[i]), 4) if i < len(scores) else None,
                "bounding_box": polys[i].tolist() if hasattr(polys[i], "tolist") else (polys[i] if i < len(polys) else []),
            })

    reconciled_lines = []
    for line in ocr_lines:
        poly = line.get("bounding_box", [])
        cx, cy = bbox_center(poly) if poly else (0.0, 0.0)
        matched = "unassigned_region"
        for blk in layout_blocks:
            if blk.get("bbox") and point_in_box(cx, cy, blk["bbox"], pad=4.0):
                matched = blk["label"]
                break
        reconciled_lines.append({**line, "layout_region": matched})
    timings["hybrid_reconciliation"] = time.perf_counter() - t2

    t3 = time.perf_counter()
    tokens = normalize_tokens(ocr_lines, width, height)
    table_bbox = next((b["bbox"] for b in layout_blocks if b.get("label") == "table"), None)
    table_res = reconstruct_table_dynamic(tokens, table_bbox=table_bbox)
    timings["table_reconstruction"] = time.perf_counter() - t3

    t4 = time.perf_counter()
    crop_init_s = 0.0
    if ocr_crop is None:
        tc0 = time.perf_counter()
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
        crop_init_s = time.perf_counter() - tc0

    for miss in table_res.get("missing_cell_boxes", []):
        if miss["role"] == "quantity":
            rec = recover_missing_cell_with_crop(BILL_PATH, miss["crop_box"], ocr_crop, use_adaptive_thresh=True)
            if rec and rec["text"].isdigit():
                table_res["rows"][miss["row"] - 1]["cells"]["quantity"] = rec
    for mh in table_res.get("missing_header_boxes", []):
        recover_missing_header_with_crop(BILL_PATH, mh["crop_box"], ocr_crop)

    if cold_crop_init:
        del ocr_crop
        gc.collect()
    timings["targeted_ocr_crop_init"] = crop_init_s
    timings["targeted_ocr_recovery"] = time.perf_counter() - t4

    t5 = time.perf_counter()
    classify_document(reconciled_lines)
    detect_general_fields_dynamic(tokens, layout_blocks)
    financial = detect_financial_fields_dynamic(tokens)
    timings["field_extraction"] = time.perf_counter() - t5

    t6 = time.perf_counter()
    sum_lines = sum(
        parse_number(r["cells"].get("line_total", {}).get("text")) or 0.0
        for r in table_res.get("rows", [])
    )
    sub_v = financial["subtotal"]["value"]
    tot_v = financial["grand_total"]["value"]
    _ = (sub_v is not None and abs(sum_lines - sub_v) < 1e-6 and tot_v is not None)
    timings["financial_validation"] = time.perf_counter() - t6

    timings["total_inference"] = sum(v for k, v in timings.items())
    return {k: round(v, 4) for k, v in timings.items()}


def main() -> None:
    proc = psutil.Process(os.getpid())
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
    struct_init_s = round(time.perf_counter() - t0, 3)

    # Cold run (including cold crop init as in CLI)
    cold = profile_once(struct_pipe, None, cold_crop_init=True)
    rss_cold = round(proc.memory_info().rss / (1024 * 1024), 1)

    # Warm runs with reused ocr_crop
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
    warm_runs = [profile_once(struct_pipe, ocr_crop, cold_crop_init=False) for _ in range(2)]
    rss_warm = round(proc.memory_info().rss / (1024 * 1024), 1)

    out = {
        "struct_init_seconds": struct_init_s,
        "cold_run": cold,
        "warm_runs": warm_runs,
        "rss_cold_mb": rss_cold,
        "rss_warm_mb": rss_warm,
    }
    Path("outputs/stage_profile.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()

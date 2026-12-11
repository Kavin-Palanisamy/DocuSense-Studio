"""Benchmark Baseline vs Optimized (PP-StructureV3 layout-only + overall_ocr_res + dynamic table)."""
import gc
import json
import os
import time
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
from dynamic_table_reconstruction import recover_missing_header_with_crop, reconstruct_table_dynamic
from evaluate_accuracy import evaluate_text
from evaluate_real_world import evaluate_numeric_accuracy, normalize_text

os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"

IMAGE_PATH = Path("data/real_bills/medical/bills.jpeg")


def run_optimized_once(pipe: PPStructureV3, ocr_crop: PaddleOCR, width: int, height: int) -> dict:
    t0 = time.perf_counter()
    res_list = list(pipe.predict(str(IMAGE_PATH)))

    ocr_lines = []
    layout_blocks = []
    for res in res_list:
        rd = res.json if hasattr(res, "json") else {}
        payload = rd.get("res", rd) if isinstance(rd, dict) else {}

        for blk in payload.get("parsing_res_list", []):
            layout_blocks.append({
                "label": blk.get("block_label"),
                "bbox": blk.get("block_bbox"),
            })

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

    tokens = normalize_tokens(ocr_lines, width, height)
    table_bbox = next((b["bbox"] for b in layout_blocks if b.get("label") == "table"), None)
    table_res = reconstruct_table_dynamic(tokens, table_bbox=table_bbox)

    for miss in table_res.get("missing_cell_boxes", []):
        if miss["role"] == "quantity":
            rec = recover_missing_cell_with_crop(IMAGE_PATH, miss["crop_box"], ocr_crop, use_adaptive_thresh=True)
            if rec and rec["text"].isdigit():
                table_res["rows"][miss["row"] - 1]["cells"]["quantity"] = rec

    recovered_headers = []
    for mh in table_res.get("missing_header_boxes", []):
        rec_h = recover_missing_header_with_crop(IMAGE_PATH, mh["crop_box"], ocr_crop)
        if rec_h:
            recovered_headers.append(rec_h)

    general = detect_general_fields_dynamic(tokens, layout_blocks)
    financial = detect_financial_fields_dynamic(tokens)
    elapsed = time.perf_counter() - t0

    return {
        "elapsed_seconds": elapsed,
        "ocr_lines": ocr_lines,
        "layout_blocks": layout_blocks,
        "table_res": table_res,
        "general": general,
        "financial": financial,
        "recovered_headers": recovered_headers,
    }


def main() -> None:
    proc = psutil.Process(os.getpid())
    with Image.open(IMAGE_PATH) as im:
        width, height = im.size

    t0 = time.perf_counter()
    pipe = PPStructureV3(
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
    init_s = round(time.perf_counter() - t0, 3)

    # 1 warm-up + 3 timed runs
    first_out = run_optimized_once(pipe, ocr_crop, width, height)
    warm_times = []
    for _ in range(3):
        warm_times.append(round(run_optimized_once(pipe, ocr_crop, width, height)["elapsed_seconds"], 3))

    rss_mb = round(proc.memory_info().rss / (1024 * 1024), 1)

    gt_text = Path("data/ground_truth/text/bills.txt").read_text(encoding="utf-8")
    pred_text = "\n".join(l["text"] for l in first_out["ocr_lines"])
    norm_m = evaluate_text(normalize_text(gt_text), normalize_text(pred_text))
    num_m = evaluate_numeric_accuracy(gt_text, pred_text)

    qtys = [int(r["cells"]["quantity"]["text"]) for r in first_out["table_res"]["rows"]]
    totals = [parse_number(r["cells"]["line_total"]["text"]) for r in first_out["table_res"]["rows"]]

    summary = {
        "init_seconds": init_s,
        "first_inference_seconds": round(first_out["elapsed_seconds"], 3),
        "warm_times": warm_times,
        "warm_avg_seconds": round(sum(warm_times) / len(warm_times), 3),
        "warm_min_seconds": min(warm_times),
        "warm_max_seconds": max(warm_times),
        "memory_rss_mb": rss_mb,
        "norm_cer": norm_m["cer"],
        "norm_wer": norm_m["wer"],
        "numeric_accuracy": num_m["accuracy"],
        "qtys": qtys,
        "totals": totals,
        "subtotal": first_out["financial"]["subtotal"]["value"],
        "grand_total": first_out["financial"]["grand_total"]["value"],
        "recovered_headers": first_out["recovered_headers"],
    }

    Path("outputs/optimization_benchmark.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))

    del pipe, ocr_crop
    gc.collect()


if __name__ == "__main__":
    main()

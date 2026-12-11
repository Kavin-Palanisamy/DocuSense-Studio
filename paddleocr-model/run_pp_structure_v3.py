"""Run lightweight CPU PP-StructureV3 on bills.jpeg with PP-OCRv6 Small."""
import json
import os
import time
from pathlib import Path
import psutil
from paddleocr import PPStructureV3
from evaluate_real_world import evaluate_numeric_accuracy

STRUCTURE_CONFIG = {
    "device": "cpu",
    "enable_mkldnn": False,
    "text_detection_model_name": "PP-OCRv6_small_det",
    "text_recognition_model_name": "PP-OCRv6_small_rec",
    "use_doc_orientation_classify": False,
    "use_doc_unwarping": False,
    "use_textline_orientation": False,
    "use_seal_recognition": False,
    "use_formula_recognition": False,
    "use_chart_recognition": False,
    "use_region_detection": False,
    "use_table_recognition": True,
}


def main() -> None:
    image_path = Path("data/real_bills/medical/bills.jpeg")
    out_dir = Path("outputs/pp_structure_v3")
    vis_dir = Path("visualizations/pp_structure_v3")
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_dir.mkdir(parents=True, exist_ok=True)

    proc = psutil.Process(os.getpid())
    mem_before = proc.memory_info().rss / (1024 * 1024)

    t0 = time.perf_counter()
    pipeline = PPStructureV3(**STRUCTURE_CONFIG)
    init_sec = time.perf_counter() - t0

    # First (cold) inference
    t1 = time.perf_counter()
    results = list(pipeline.predict(str(image_path)))
    first_sec = time.perf_counter() - t1

    # 2 warm inferences
    warm_times = []
    for _ in range(2):
        tw = time.perf_counter()
        list(pipeline.predict(str(image_path)))
        warm_times.append(time.perf_counter() - tw)

    mem_after = proc.memory_info().rss / (1024 * 1024)

    all_json = []
    md_parts = []
    layout_blocks = []
    tables = []

    for res in results:
        if hasattr(res, "save_to_json"):
            res.save_to_json(str(out_dir))
        if hasattr(res, "save_to_markdown"):
            res.save_to_markdown(str(out_dir))
        if hasattr(res, "save_to_img"):
            res.save_to_img(str(vis_dir))

        res_dict = res.json if hasattr(res, "json") else {}
        all_json.append(res_dict)
        payload = res_dict.get("res", res_dict) if isinstance(res_dict, dict) else {}

        for blk in payload.get("parsing_res_list", []):
            layout_blocks.append({
                "label": blk.get("block_label"),
                "bbox": blk.get("block_bbox"),
                "content": blk.get("block_content"),
            })

        for tbl in payload.get("table_res_list", []):
            tables.append({
                "pred_html": tbl.get("pred_html"),
                "cell_box_list": tbl.get("cell_box_list"),
            })

        if hasattr(res, "markdown") and isinstance(res.markdown, dict):
            md_parts.append(res.markdown.get("markdown_texts", ""))

    md_text = "\n\n".join(md_parts)
    (out_dir / "bills_extracted.md").write_text(md_text, encoding="utf-8")

    gt_text = Path("data/ground_truth/bills.txt").read_text(encoding="utf-8")
    combined_text = "\n".join(b.get("content", "") or "" for b in layout_blocks)
    num_eval = evaluate_numeric_accuracy(gt_text, combined_text)

    summary = {
        "config": STRUCTURE_CONFIG,
        "init_seconds": round(init_sec, 3),
        "first_inference_seconds": round(first_sec, 3),
        "warm_inference_seconds": [round(t, 3) for t in warm_times],
        "avg_warm_seconds": round(sum(warm_times) / len(warm_times), 3),
        "memory_before_mb": round(mem_before, 1),
        "memory_after_mb": round(mem_after, 1),
        "layout_blocks_count": len(layout_blocks),
        "tables_count": len(tables),
        "layout_blocks": layout_blocks,
        "tables": tables,
        "numeric_accuracy": num_eval,
    }
    (out_dir / "bills_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print(f"Init: {summary['init_seconds']}s | First: {summary['first_inference_seconds']}s | Warm avg: {summary['avg_warm_seconds']}s")
    print(f"Memory RSS: {summary['memory_before_mb']} MB -> {summary['memory_after_mb']} MB")
    print(f"Layout blocks: {summary['layout_blocks_count']} | Tables: {summary['tables_count']}")
    print(f"Numeric accuracy: {num_eval}")


if __name__ == "__main__":
    main()

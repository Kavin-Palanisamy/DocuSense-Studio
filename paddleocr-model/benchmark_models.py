"""Benchmark PP-OCRv6 Small vs PP-OCRv6 Medium on CPU and save visualizations."""
import json
import os
import time
from pathlib import Path
import psutil
from PIL import Image, ImageDraw
from paddleocr import PaddleOCR

BASE_CONFIG = {
    "lang": "en",
    "device": "cpu",
    "enable_mkldnn": False,
    "use_doc_orientation_classify": False,
    "use_doc_unwarping": False,
    "use_textline_orientation": False,
}

MODELS = {
    "PP-OCRv6_small": {
        **BASE_CONFIG,
        "text_detection_model_name": "PP-OCRv6_small_det",
        "text_recognition_model_name": "PP-OCRv6_small_rec",
    },
    "PP-OCRv6_medium": {
        **BASE_CONFIG,
        "text_detection_model_name": "PP-OCRv6_medium_det",
        "text_recognition_model_name": "PP-OCRv6_medium_rec",
    },
}


def draw_visualization(image_path: Path, lines: list, out_path: Path) -> None:
    img = Image.open(image_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    for item in lines:
        poly = item["bounding_box"]
        if poly and len(poly) >= 4:
            pts = [tuple(p) for p in poly]
            draw.polygon(pts, outline=(0, 120, 215), width=2)
            label = f"{item['text']} ({item['confidence']:.2f})"
            draw.text((pts[0][0], max(0, pts[0][1] - 14)), label, fill=(200, 0, 0))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path)


def benchmark_model(name: str, cfg: dict, image_path: Path, warm_runs: int = 3) -> dict:
    proc = psutil.Process(os.getpid())
    mem_before_mb = proc.memory_info().rss / (1024 * 1024)

    t0 = time.perf_counter()
    ocr = PaddleOCR(**cfg)
    init_time = time.perf_counter() - t0

    # First (cold) inference
    t1 = time.perf_counter()
    first_res = ocr.predict(str(image_path))
    first_time = time.perf_counter() - t1

    # Warm inferences
    warm_times = []
    for _ in range(warm_runs):
        tw0 = time.perf_counter()
        ocr.predict(str(image_path))
        warm_times.append(time.perf_counter() - tw0)

    mem_after_mb = proc.memory_info().rss / (1024 * 1024)

    lines = []
    for res in first_res:
        res_dict = res.json if hasattr(res, "json") else res
        payload = res_dict.get("res", res_dict) if isinstance(res_dict, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        polys = payload.get("dt_polys", payload.get("rec_polys", []))
        for idx, text in enumerate(texts):
            score = float(scores[idx]) if idx < len(scores) else 0.0
            bbox = polys[idx].tolist() if hasattr(polys[idx], "tolist") else (polys[idx] if idx < len(polys) else [])
            lines.append({
                "reading_order": idx + 1,
                "text": text,
                "confidence": round(score, 4),
                "bounding_box": bbox,
            })

    draw_visualization(image_path, lines, Path(f"visualizations/{name}_sample.png"))

    return {
        "model": name,
        "init_seconds": round(init_time, 3),
        "first_inference_seconds": round(first_time, 3),
        "warm_inference_seconds": [round(t, 3) for t in warm_times],
        "avg_warm_seconds": round(sum(warm_times) / len(warm_times), 3),
        "min_warm_seconds": round(min(warm_times), 3),
        "max_warm_seconds": round(max(warm_times), 3),
        "lines_detected": len(lines),
        "memory_rss_mb": round(mem_after_mb, 1),
        "memory_delta_mb": round(mem_after_mb - mem_before_mb, 1),
        "lines": lines,
    }


if __name__ == "__main__":
    sample = Path("data/samples/hospital_bill_sample.png")
    results = {}
    for model_name, model_cfg in MODELS.items():
        print(f"Benchmarking {model_name}...")
        results[model_name] = benchmark_model(model_name, model_cfg, sample)
        r = results[model_name]
        print(
            f"  init={r['init_seconds']}s | first={r['first_inference_seconds']}s | "
            f"warm_avg={r['avg_warm_seconds']}s (min={r['min_warm_seconds']}s, max={r['max_warm_seconds']}s) | "
            f"lines={r['lines_detected']} | rss={r['memory_rss_mb']}MB"
        )

    out_path = Path("outputs/benchmark_comparison.json")
    out_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"Saved benchmark results to {out_path}")

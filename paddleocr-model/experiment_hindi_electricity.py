"""Exploratory Hindi (devanagari_PP-OCRv5_mobile_rec) vs English (PP-OCRv6_small) on Urjas Electricity Bill."""
import gc
import json
import os
import time
from pathlib import Path
import psutil
from paddleocr import PaddleOCR

BILL_PATH = Path("data/independent_bills/electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg")
OUT_DIR = Path("outputs/exploratory_hindi")

MODELS = {
    "PP-OCRv6_small_EN": {
        "lang": "en",
        "device": "cpu",
        "enable_mkldnn": False,
        "text_detection_model_name": "PP-OCRv6_small_det",
        "text_recognition_model_name": "PP-OCRv6_small_rec",
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
    },
    "PP-OCRv5_hindi_HI": {
        "lang": "hi",
        "device": "cpu",
        "enable_mkldnn": False,
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
    },
}


def has_devanagari(text: str) -> bool:
    return any("\u0900" <= ch <= "\u097f" for ch in text)


def run_model(name: str, cfg: dict) -> dict:
    proc = psutil.Process(os.getpid())
    mem_before = proc.memory_info().rss / (1024 * 1024)

    t0 = time.perf_counter()
    ocr = PaddleOCR(**cfg)
    init_s = time.perf_counter() - t0

    t1 = time.perf_counter()
    first_res = ocr.predict(str(BILL_PATH))
    first_s = time.perf_counter() - t1

    t2 = time.perf_counter()
    ocr.predict(str(BILL_PATH))
    warm_s = time.perf_counter() - t2

    mem_after = proc.memory_info().rss / (1024 * 1024)

    lines = []
    for res in first_res:
        rd = res.json if hasattr(res, "json") else {}
        payload = rd.get("res", rd) if isinstance(rd, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        polys = payload.get("dt_polys", [])
        for i, txt in enumerate(texts):
            sc = float(scores[i]) if i < len(scores) else 0.0
            poly = polys[i].tolist() if hasattr(polys[i], "tolist") else (polys[i] if i < len(polys) else [])
            lines.append({
                "line": len(lines) + 1,
                "text": txt,
                "confidence": round(sc, 4),
                "has_devanagari": has_devanagari(txt),
                "bounding_box": poly,
            })

    (OUT_DIR / f"electricity_{name}.txt").write_text("\n".join(l["text"] for l in lines), encoding="utf-8")
    (OUT_DIR / f"electricity_{name}.json").write_text(json.dumps(lines, indent=2, ensure_ascii=False), encoding="utf-8")

    confs = [l["confidence"] for l in lines]
    dev_lines = [l for l in lines if l["has_devanagari"]]

    del ocr
    gc.collect()

    return {
        "model": name,
        "init_seconds": round(init_s, 3),
        "first_inference_seconds": round(first_s, 3),
        "warm_inference_seconds": round(warm_s, 3),
        "memory_before_mb": round(mem_before, 1),
        "memory_after_mb": round(mem_after, 1),
        "total_lines": len(lines),
        "devanagari_lines": len(dev_lines),
        "avg_confidence": round(sum(confs) / len(confs), 4) if confs else 0.0,
        "sample_lines": [
            {"text": l["text"], "conf": l["confidence"]}
            for l in lines[:12]
        ],
        "sample_devanagari": [
            {"text": l["text"], "conf": l["confidence"]}
            for l in dev_lines[:8]
        ],
    }


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summary = {}
    for name, cfg in MODELS.items():
        print(f"Running {name}...")
        summary[name] = run_model(name, cfg)
        s = summary[name]
        print(
            f"  init={s['init_seconds']}s | first={s['first_inference_seconds']}s | warm={s['warm_inference_seconds']}s | "
            f"lines={s['total_lines']} (devanagari={s['devanagari_lines']}) | avg_conf={s['avg_confidence']} | rss={s['memory_after_mb']}MB"
        )

    (OUT_DIR / "comparison_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()

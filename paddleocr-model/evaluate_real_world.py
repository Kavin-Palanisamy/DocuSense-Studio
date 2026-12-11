"""Real-world OCR evaluation pipeline for PP-OCRv6 Small, PP-OCRv6 Medium, and PP-OCRv5 Tamil."""
from collections import Counter
from decimal import Decimal, InvalidOperation
import gc
import json
import os
import re
import time
from pathlib import Path
import psutil
from paddleocr import PaddleOCR
from evaluate_accuracy import evaluate_text

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".pdf"}

MODEL_CONFIGS = {
    "PP-OCRv6_small": {
        "lang": "en",
        "device": "cpu",
        "enable_mkldnn": False,
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
        "text_detection_model_name": "PP-OCRv6_small_det",
        "text_recognition_model_name": "PP-OCRv6_small_rec",
    },
    "PP-OCRv6_medium": {
        "lang": "en",
        "device": "cpu",
        "enable_mkldnn": False,
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
        "text_detection_model_name": "PP-OCRv6_medium_det",
        "text_recognition_model_name": "PP-OCRv6_medium_rec",
    },
    "PP-OCRv5_tamil": {
        "lang": "ta",
        "device": "cpu",
        "enable_mkldnn": False,
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
    },
}


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def _normalize_number_token(token: str) -> str:
    cleaned = token.replace(",", "").strip()
    try:
        return format(Decimal(cleaned).normalize(), "f")
    except InvalidOperation:
        return cleaned


def evaluate_numeric_accuracy(gt_text: str, pred_text: str) -> dict | None:
    pattern = r"\b\d+(?:,\d{3})*(?:\.\d+)?\b"
    gt_tokens = [_normalize_number_token(m) for m in re.findall(pattern, gt_text)]
    if not gt_tokens:
        return None

    pred_tokens = [_normalize_number_token(m) for m in re.findall(pattern, pred_text)]
    gt_counts = Counter(gt_tokens)
    pred_counts = Counter(pred_tokens)

    matched: list[str] = []
    unmatched_expected: list[str] = []
    remaining_pred = pred_counts.copy()

    for tok in gt_tokens:
        if remaining_pred[tok] > 0:
            matched.append(tok)
            remaining_pred[tok] -= 1
        else:
            unmatched_expected.append(tok)

    unmatched_predicted: list[str] = []
    for tok, count in remaining_pred.items():
        unmatched_predicted.extend([tok] * count)

    return {
        "accuracy": round(len(matched) / len(gt_tokens), 4),
        "matched": matched,
        "unmatched_expected": unmatched_expected,
        "unmatched_predicted": unmatched_predicted,
    }


def extract_regex_accuracy(gt_text: str, pred_text: str, pattern: str) -> float | None:
    gt_matches = re.findall(pattern, gt_text, flags=re.IGNORECASE)
    if not gt_matches:
        return None
    pred_matches = re.findall(pattern, pred_text, flags=re.IGNORECASE)
    pred_counts = Counter(m.lower() for m in pred_matches)
    hits = 0
    for m in gt_matches:
        key = m.lower()
        if pred_counts[key] > 0:
            hits += 1
            pred_counts[key] -= 1
    return round(hits / len(gt_matches), 4)


def discover_dataset(real_bills_dir: Path, gt_dir: Path) -> list[dict]:
    samples = []
    for img_path in sorted(real_bills_dir.rglob("*")):
        if img_path.is_file() and img_path.suffix.lower() in SUPPORTED_EXTENSIONS:
            gt_path = gt_dir / f"{img_path.stem}.txt"
            samples.append({
                "category": img_path.parent.name,
                "image_path": img_path,
                "gt_path": gt_path if gt_path.exists() else None,
            })
    return samples


def run_pipeline() -> None:
    real_bills_dir = Path("data/real_bills")
    gt_dir = Path("data/ground_truth")
    samples = discover_dataset(real_bills_dir, gt_dir)

    if not samples:
        print("BLOCKED: No genuine bill images found in data/real_bills/.")
        print("Add real images to data/real_bills/<category>/ and matching .txt files to data/ground_truth/.")
        return

    pred_dir = Path("outputs/predictions")
    pred_dir.mkdir(parents=True, exist_ok=True)
    proc = psutil.Process(os.getpid())
    report: dict = {"total_images": len(samples), "models": {}}

    for model_name, cfg in MODEL_CONFIGS.items():
        print(f"\n=== Evaluating {model_name} ===")
        t0 = time.perf_counter()
        ocr = PaddleOCR(**cfg)
        init_sec = time.perf_counter() - t0

        doc_results = []
        warm_times_all = []

        for sample in samples:
            # First (warm-up) inference
            t_first = time.perf_counter()
            res_list = ocr.predict(str(sample["image_path"]))
            first_sec = time.perf_counter() - t_first

            # 3 timed warm inference iterations
            warm_times = []
            for _ in range(3):
                t_w = time.perf_counter()
                ocr.predict(str(sample["image_path"]))
                warm_times.append(time.perf_counter() - t_w)
            warm_times_all.extend(warm_times)

            lines = []
            detailed_items = []
            for res in res_list:
                res_dict = res.json if hasattr(res, "json") else res
                payload = res_dict.get("res", res_dict) if isinstance(res_dict, dict) else {}
                texts = payload.get("rec_texts", [])
                scores = payload.get("rec_scores", [])
                polys = payload.get("dt_polys", payload.get("rec_polys", []))
                for i, text in enumerate(texts):
                    lines.append(text)
                    score = float(scores[i]) if i < len(scores) else None
                    bbox = polys[i].tolist() if hasattr(polys[i], "tolist") else (polys[i] if i < len(polys) else [])
                    detailed_items.append({
                        "reading_order": len(detailed_items) + 1,
                        "text": text,
                        "confidence": round(score, 4) if score is not None else None,
                        "bounding_box": bbox,
                    })

            pred_text = "\n".join(lines)
            stem = sample["image_path"].stem
            (pred_dir / f"{stem}_{model_name}.txt").write_text(pred_text, encoding="utf-8")
            (pred_dir / f"{stem}_{model_name}.json").write_text(
                json.dumps({"file": str(sample["image_path"]), "model": model_name, "lines": detailed_items}, indent=2),
                encoding="utf-8",
            )

            entry = {
                "file": str(sample["image_path"]),
                "category": sample["category"],
                "first_inference_seconds": round(first_sec, 3),
                "warm_inference_seconds": [round(t, 3) for t in warm_times],
                "avg_warm_seconds": round(sum(warm_times) / len(warm_times), 3),
                "min_warm_seconds": round(min(warm_times), 3),
                "max_warm_seconds": round(max(warm_times), 3),
                "lines_detected": len(lines),
            }

            if sample["gt_path"]:
                gt_text = sample["gt_path"].read_text(encoding="utf-8")
                raw_metrics = evaluate_text(gt_text, pred_text)
                norm_metrics = evaluate_text(normalize_text(gt_text), normalize_text(pred_text))
                entry["raw_metrics"] = raw_metrics
                entry["normalized_metrics"] = norm_metrics
                entry["exact_match"] = normalize_text(gt_text) == normalize_text(pred_text)
                entry["numeric_accuracy"] = evaluate_numeric_accuracy(gt_text, pred_text)
                entry["date_accuracy"] = extract_regex_accuracy(gt_text, pred_text, r"\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b")
                entry["invoice_no_accuracy"] = extract_regex_accuracy(gt_text, pred_text, r"(?:inv|bill|receipt)[\s:#-]*[a-z0-9-]+")
            else:
                entry["warning"] = "Missing ground-truth .txt file"

            doc_results.append(entry)

        rss_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
        report["models"][model_name] = {
            "init_seconds": round(init_sec, 3),
            "avg_warm_seconds": round(sum(warm_times_all) / len(warm_times_all), 3),
            "min_warm_seconds": round(min(warm_times_all), 3),
            "max_warm_seconds": round(max(warm_times_all), 3),
            "memory_rss_mb": rss_mb,
            "documents": doc_results,
        }

        del ocr
        gc.collect()

    out_path = Path("outputs/real_world_evaluation.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nSaved real-world evaluation to {out_path}")


if __name__ == "__main__":
    run_pipeline()

"""Run PaddleOCR CPU inference on a sample bill image and save structured JSON output."""
import json
import sys
import time
from pathlib import Path
from paddleocr import PaddleOCR
from config import OCR_CONFIG


def run_inference(image_path: Path, output_json: Path) -> None:
    if not image_path.exists():
        raise FileNotFoundError(f"Image not found: {image_path}")

    t_init_start = time.perf_counter()
    ocr = PaddleOCR(**OCR_CONFIG)
    t_init_end = time.perf_counter()

    t_infer_start = time.perf_counter()
    results = ocr.predict(str(image_path))
    t_infer_end = time.perf_counter()

    items = []
    for res in results:
        res_dict = res.json if hasattr(res, "json") else res
        payload = res_dict.get("res", res_dict) if isinstance(res_dict, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        polys = payload.get("dt_polys", payload.get("rec_polys", []))

        for idx, text in enumerate(texts):
            score = float(scores[idx]) if idx < len(scores) else None
            bbox = polys[idx].tolist() if hasattr(polys[idx], "tolist") else (polys[idx] if idx < len(polys) else [])
            items.append({
                "reading_order": idx + 1,
                "text": text,
                "confidence": round(score, 4) if score is not None else None,
                "bounding_box": bbox,
            })

    output_data = {
        "image_path": str(image_path),
        "model_config": OCR_CONFIG,
        "model_init_seconds": round(t_init_end - t_init_start, 3),
        "inference_seconds": round(t_infer_end - t_infer_start, 3),
        "total_lines_detected": len(items),
        "lines": items,
    }

    output_json.parent.mkdir(parents=True, exist_ok=True)
    output_json.write_text(json.dumps(output_data, indent=2), encoding="utf-8")

    print(f"Model init time : {output_data['model_init_seconds']}s")
    print(f"Inference time  : {output_data['inference_seconds']}s")
    print(f"Lines detected  : {output_data['total_lines_detected']}")
    print("-" * 60)
    for item in items:
        print(f"[{item['reading_order']:02d}] ({item['confidence']:.4f}) {item['text']} | bbox={item['bounding_box']}")
    print("-" * 60)
    print(f"Saved JSON to {output_json}")


if __name__ == "__main__":
    img = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/samples/hospital_bill_sample.png")
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("outputs/sample_ocr_result.json")
    run_inference(img, out)

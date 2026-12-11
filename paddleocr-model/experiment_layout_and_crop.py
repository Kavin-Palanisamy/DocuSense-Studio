"""Task 2 & Task 3: Layout parameter experiments and right-hand summary region-crop OCR."""
import gc
import json
import os
import time
from pathlib import Path
import psutil
from PIL import Image, ImageDraw
from paddleocr import PaddleOCR, PPStructureV3

IMAGE_PATH = Path("data/real_bills/medical/bills.jpeg")
OUT_DIR = Path("outputs/pp_structure_v3")
VIS_DIR = Path("visualizations/pp_structure_v3")

BASE_STRUCT = {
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


def run_layout_experiments() -> dict:
    experiments = {
        "layout_threshold_0.25": {**BASE_STRUCT, "layout_threshold": 0.25},
        "layout_unclip_1.2": {**BASE_STRUCT, "layout_unclip_ratio": 1.2},
    }
    results = {}
    proc = psutil.Process(os.getpid())

    for name, cfg in experiments.items():
        print(f"Running layout experiment: {name}")
        t0 = time.perf_counter()
        pipe = PPStructureV3(**cfg)
        init_s = time.perf_counter() - t0

        t1 = time.perf_counter()
        res_list = list(pipe.predict(str(IMAGE_PATH)))
        infer_s = time.perf_counter() - t1

        boxes = []
        blocks = []
        for res in res_list:
            d = res.json if hasattr(res, "json") else {}
            payload = d.get("res", d) if isinstance(d, dict) else {}
            boxes = payload.get("layout_det_res", {}).get("boxes", [])
            blocks = payload.get("parsing_res_list", [])

        has_220 = any("220" in (b.get("block_content") or "") for b in blocks)
        results[name] = {
            "init_seconds": round(init_s, 3),
            "inference_seconds": round(infer_s, 3),
            "memory_rss_mb": round(proc.memory_info().rss / (1024 * 1024), 1),
            "raw_layout_boxes": len(boxes),
            "parsing_blocks": len(blocks),
            "captured_220_summary": has_220,
            "box_labels_scores": [
                {"label": b.get("label"), "score": round(b.get("score", 0), 4), "coord": [round(x, 1) for x in b.get("coordinate", [])]}
                for b in boxes
            ],
        }
        del pipe
        gc.collect()

    return results


def run_summary_region_crop() -> dict:
    img = Image.open(IMAGE_PATH).convert("RGB")
    # Verified coordinates for right-hand summary (Sub Total, Tax, Total, Authorised Sign)
    crop_box = (380, 495, 580, 645)
    cropped = img.crop(crop_box)
    crop_path = OUT_DIR / "summary_crop.png"
    cropped.save(crop_path)

    ocr = PaddleOCR(
        lang="en",
        device="cpu",
        enable_mkldnn=False,
        text_detection_model_name="PP-OCRv6_small_det",
        text_recognition_model_name="PP-OCRv6_small_rec",
        use_doc_orientation_classify=False,
        use_doc_unwarping=False,
        use_textline_orientation=False,
    )
    t0 = time.perf_counter()
    res_list = ocr.predict(str(crop_path))
    infer_s = time.perf_counter() - t0

    lines = []
    draw = ImageDraw.Draw(cropped)
    for res in res_list:
        d = res.json if hasattr(res, "json") else {}
        payload = d.get("res", d) if isinstance(d, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        polys = payload.get("dt_polys", [])
        for i, txt in enumerate(texts):
            sc = float(scores[i]) if i < len(scores) else 0.0
            poly = polys[i].tolist() if hasattr(polys[i], "tolist") else []
            lines.append({"text": txt, "confidence": round(sc, 4), "bbox": poly})
            if len(poly) >= 4:
                draw.polygon([tuple(p) for p in poly], outline=(0, 120, 215), width=2)
                draw.text((poly[0][0], max(0, poly[0][1] - 12)), f"{txt} ({sc:.2f})", fill=(200, 0, 0))

    cropped.save(VIS_DIR / "summary_crop_ocr.png")
    return {
        "crop_box": list(crop_box),
        "inference_seconds": round(infer_s, 3),
        "lines": lines,
    }


if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    VIS_DIR.mkdir(parents=True, exist_ok=True)

    layout_exp = run_layout_experiments()
    crop_res = run_summary_region_crop()

    combined = {"layout_experiments": layout_exp, "summary_crop_ocr": crop_res}
    (OUT_DIR / "layout_and_crop_experiments.json").write_text(json.dumps(combined, indent=2), encoding="utf-8")
    print("Crop OCR lines:", [(x["text"], x["confidence"]) for x in crop_res["lines"]])
    for k, v in layout_exp.items():
        print(f"{k}: raw_boxes={v['raw_layout_boxes']}, blocks={v['parsing_blocks']}, captured_220={v['captured_220_summary']}, time={v['inference_seconds']}s")

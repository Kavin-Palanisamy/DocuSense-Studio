"""Task 2, 3, 4: Targeted region cropping, 6 preprocessing variants, and PP-OCRv6 Small testing."""
import json
import time
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageEnhance
from paddleocr import PaddleOCR

IMAGE_PATH = Path("data/real_bills/medical/bills.jpeg")
CROP_DIR = Path("data/processed/targeted_crops")

TARGETS = {
    "row1_qty": {"box": (440, 275, 500, 315), "expected": "1"},
    "account_name": {"box": (222, 583, 290, 617), "expected": "Lorem Ipsum"},
}


def build_variants(crop: Image.Image, prefix: str) -> dict[str, Path]:
    CROP_DIR.mkdir(parents=True, exist_ok=True)
    variants: dict[str, Image.Image] = {}

    variants["original"] = crop
    variants["enlarge_2x"] = crop.resize((crop.width * 2, crop.height * 2), Image.Resampling.BICUBIC)
    variants["enlarge_3x"] = crop.resize((crop.width * 3, crop.height * 3), Image.Resampling.BICUBIC)

    gray = crop.convert("L")
    variants["grayscale"] = gray.convert("RGB")
    variants["contrast_enhanced"] = ImageEnhance.Contrast(gray).enhance(2.2).convert("RGB")

    # Adaptive thresholding on 3x gray for readable strokes
    gray_3x = np.array(gray.resize((crop.width * 3, crop.height * 3), Image.Resampling.BICUBIC))
    thresh = cv2.adaptiveThreshold(
        gray_3x, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 15, 6
    )
    variants["adaptive_threshold"] = Image.fromarray(thresh).convert("RGB")

    paths = {}
    for v_name, img_obj in variants.items():
        p = CROP_DIR / f"{prefix}_{v_name}.png"
        img_obj.save(p)
        paths[v_name] = p
    return paths


def main() -> None:
    orig = Image.open(IMAGE_PATH).convert("RGB")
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

    all_results: dict[str, dict] = {}
    for target_name, info in TARGETS.items():
        crop = orig.crop(info["box"])
        variant_paths = build_variants(crop, target_name)
        target_res = {"crop_box": list(info["box"]), "expected": info["expected"], "variants": {}}

        for v_name, v_path in variant_paths.items():
            t0 = time.perf_counter()
            res_list = ocr.predict(str(v_path))
            elapsed = time.perf_counter() - t0

            dets = []
            for res in res_list:
                d = res.json if hasattr(res, "json") else {}
                payload = d.get("res", d) if isinstance(d, dict) else {}
                texts = payload.get("rec_texts", [])
                scores = payload.get("rec_scores", [])
                polys = payload.get("dt_polys", [])
                for i, txt in enumerate(texts):
                    sc = float(scores[i]) if i < len(scores) else 0.0
                    poly = polys[i].tolist() if hasattr(polys[i], "tolist") else []
                    dets.append({"text": txt, "confidence": round(sc, 4), "bbox": poly})

            combined_txt = " ".join(x["text"] for x in dets).strip()
            exact_match = combined_txt == info["expected"]
            target_res["variants"][v_name] = {
                "image_path": str(v_path),
                "inference_seconds": round(elapsed, 3),
                "detections": dets,
                "combined_text": combined_txt,
                "exact_match": exact_match,
            }
            print(f"[{target_name} | {v_name}] text={combined_txt!r} | match={exact_match} | conf={[x['confidence'] for x in dets]} | {elapsed:.3f}s")

        all_results[target_name] = target_res

    out_path = Path("outputs/targeted_ocr_experiments.json")
    out_path.write_text(json.dumps(all_results, indent=2), encoding="utf-8")
    print(f"Saved results to {out_path}")


if __name__ == "__main__":
    main()

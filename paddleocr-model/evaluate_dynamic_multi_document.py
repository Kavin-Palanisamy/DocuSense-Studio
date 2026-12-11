"""Complete sequential dynamic multi-document evaluation pipeline."""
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
from dynamic_table_reconstruction import reconstruct_table_dynamic
from evaluate_accuracy import evaluate_text
from evaluate_real_world import normalize_text
from extract_bill_info import classify_document
from validate_dataset import CATEGORIES, validate_dataset


def safe_exact(gt_val, pred_val) -> float | None:
    if gt_val is None:
        return None
    if isinstance(gt_val, (int, float)) and isinstance(pred_val, (int, float)):
        return 1.0 if abs(float(gt_val) - float(pred_val)) < 1e-6 else 0.0
    return 1.0 if str(gt_val).strip().lower() == str(pred_val or "").strip().lower() else 0.0


def evaluate_list_field(gt_items: list[dict], pred_rows: list[dict], gt_key: str, pred_role: str, numeric: bool = False) -> float | None:
    if not gt_items:
        return None
    hits = 0
    for i, gt_item in enumerate(gt_items):
        gt_v = gt_item.get(gt_key)
        if i >= len(pred_rows):
            continue
        cell_txt = pred_rows[i]["cells"].get(pred_role, {}).get("text")
        if numeric:
            pv = parse_number(cell_txt)
            if gt_v is not None and pv is not None and abs(float(gt_v) - pv) < 1e-6:
                hits += 1
        else:
            if gt_v is not None and cell_txt is not None and gt_v.strip().lower() == cell_txt.strip().lower():
                hits += 1
    return round(hits / len(gt_items), 4)


def main() -> None:
    val_report = validate_dataset()
    valid_docs = [d for d in val_report["documents"] if d["valid"]]
    proc = psutil.Process(os.getpid())

    en_docs = [d for d in valid_docs if d["language"] == "en"]
    ta_docs = [d for d in valid_docs if d["language"] in {"ta", "en+ta"}]

    per_doc_results: list[dict] = []

    if en_docs:
        # 1. PP-OCRv6 Small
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
        ocr_init_s = round(time.perf_counter() - t0, 3)

        ocr_cache = {}
        for d in en_docs:
            t1 = time.perf_counter()
            res_list = ocr_small.predict(d["image_path"])
            ocr_s = round(time.perf_counter() - t1, 3)
            lines = []
            for res in res_list:
                rd = res.json if hasattr(res, "json") else {}
                payload = rd.get("res", rd) if isinstance(rd, dict) else {}
                texts = payload.get("rec_texts", [])
                scores = payload.get("rec_scores", [])
                polys = payload.get("dt_polys", [])
                for i, txt in enumerate(texts):
                    lines.append({
                        "text": txt,
                        "confidence": round(float(scores[i]), 4) if i < len(scores) else None,
                        "bounding_box": polys[i].tolist() if hasattr(polys[i], "tolist") else (polys[i] if i < len(polys) else []),
                    })
            ocr_cache[d["document_id"]] = {"ocr_seconds": ocr_s, "lines": lines}

        ocr_rss = round(proc.memory_info().rss / (1024 * 1024), 1)

        # 2. PP-StructureV3 (sequential)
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
            use_table_recognition=True,
        )
        struct_init_s = round(time.perf_counter() - t0, 3)

        struct_cache = {}
        for d in en_docs:
            t1 = time.perf_counter()
            res_list = list(struct_pipe.predict(d["image_path"]))
            struct_s = round(time.perf_counter() - t1, 3)
            blocks = []
            for res in res_list:
                rd = res.json if hasattr(res, "json") else {}
                payload = rd.get("res", rd) if isinstance(rd, dict) else {}
                blocks.extend(payload.get("parsing_res_list", []))
            struct_cache[d["document_id"]] = {"layout_seconds": struct_s, "blocks": blocks}

        struct_rss = round(proc.memory_info().rss / (1024 * 1024), 1)
        del struct_pipe
        gc.collect()

        # 3. Dynamic Geometry + Table + Extraction + Targeted Crop Recovery
        for d in en_docs:
            doc_id = d["document_id"]
            img_path = Path(d["image_path"])
            with Image.open(img_path) as im:
                w, h = im.size

            gt_text = Path(f"data/ground_truth/text/{doc_id}.txt").read_text(encoding="utf-8")
            gt_fields = json.loads(Path(f"data/ground_truth/fields/{doc_id}.json").read_text(encoding="utf-8"))

            lines = ocr_cache[doc_id]["lines"]
            raw_blocks = struct_cache[doc_id]["blocks"]
            layout_blocks = [{"label": b.get("block_label"), "bbox": b.get("block_bbox")} for b in raw_blocks]
            table_bbox = next((b["bbox"] for b in layout_blocks if b["label"] == "table"), None)

            t_dyn = time.perf_counter()
            tokens = normalize_tokens(lines, w, h)
            table = reconstruct_table_dynamic(tokens, table_bbox=table_bbox)
            t_table_s = round(time.perf_counter() - t_dyn, 4)

            t_ext = time.perf_counter()
            general = detect_general_fields_dynamic(tokens, layout_blocks)
            financial = detect_financial_fields_dynamic(tokens)
            classification = classify_document(lines)

            for miss in table["missing_cell_boxes"]:
                if miss["role"] == "quantity":
                    rec = recover_missing_cell_with_crop(img_path, miss["crop_box"], ocr_small, use_adaptive_thresh=True)
                    if rec and rec["text"].isdigit():
                        table["rows"][miss["row"] - 1]["cells"]["quantity"] = rec
            t_ext_s = round(time.perf_counter() - t_ext, 4)

            pred_text = "\n".join(l["text"] for l in lines)
            raw_m = evaluate_text(gt_text, pred_text)
            norm_m = evaluate_text(normalize_text(gt_text), normalize_text(pred_text))

            gt_items = gt_fields.get("items", [])
            pred_rows = table["rows"]
            desc_acc = evaluate_list_field(gt_items, pred_rows, "description", "description", numeric=False)
            qty_acc = evaluate_list_field(gt_items, pred_rows, "quantity", "quantity", numeric=True)
            price_acc = evaluate_list_field(gt_items, pred_rows, "unit_price", "unit_price", numeric=True)
            total_acc = evaluate_list_field(gt_items, pred_rows, "line_total", "line_total", numeric=True)

            cell_accs = [x for x in (desc_acc, qty_acc, price_acc, total_acc) if x is not None]
            table_cell_acc = round(sum(cell_accs) / len(cell_accs), 4) if cell_accs else None

            cls_acc = 1.0 if classification["predicted_category"] == gt_fields.get("document_type") else 0.0

            per_doc_results.append({
                "document_id": doc_id,
                "folder_category": d["folder_category"],
                "language": d["language"],
                "metrics": {
                    "raw_cer": raw_m["cer"],
                    "norm_cer": norm_m["cer"],
                    "raw_wer": raw_m["wer"],
                    "norm_wer": norm_m["wer"],
                    "exact_document_match": normalize_text(gt_text) == normalize_text(pred_text),
                    "business_name_acc": safe_exact(gt_fields["business_name"], general["business_name"]["value"]),
                    "bill_number_acc": safe_exact(gt_fields["bill_number"], general["bill_number"]["value"]),
                    "bill_date_acc": safe_exact(gt_fields["bill_date"], general["bill_date"]["value"]),
                    "item_description_acc": desc_acc,
                    "quantity_acc": qty_acc,
                    "unit_price_acc": price_acc,
                    "line_total_acc": total_acc,
                    "subtotal_acc": safe_exact(gt_fields["subtotal"], financial["subtotal"]["value"]),
                    "tax_acc": safe_exact(gt_fields["tax"], financial["tax"]["value"]),
                    "grand_total_acc": safe_exact(gt_fields["grand_total"], financial["grand_total"]["value"]),
                    "table_cell_acc": table_cell_acc,
                    "classification_acc": cls_acc,
                },
                "timing_seconds": {
                    "ocr_init": ocr_init_s,
                    "ocr_inference": ocr_cache[doc_id]["ocr_seconds"],
                    "layout_init": struct_init_s,
                    "layout_inference": struct_cache[doc_id]["layout_seconds"],
                    "table_reconstruction": t_table_s,
                    "information_extraction": t_ext_s,
                    "total_doc_processing": round(ocr_cache[doc_id]["ocr_seconds"] + struct_cache[doc_id]["layout_seconds"] + t_table_s + t_ext_s, 3),
                },
                "memory_rss_mb": {"after_ocr": ocr_rss, "after_structure": struct_rss},
            })

        del ocr_small
        gc.collect()

    # Category-level macro averages
    category_summary = {}
    for cat in CATEGORIES:
        cat_docs = [r for r in per_doc_results if r["folder_category"] == cat]
        if not cat_docs:
            category_summary[cat] = {"tested_documents": 0, "status": "missing_documents", "macro_averages": None}
        else:
            keys = list(cat_docs[0]["metrics"].keys())
            macro = {}
            for k in keys:
                vals = [d["metrics"][k] for d in cat_docs if isinstance(d["metrics"][k], (int, float)) and not isinstance(d["metrics"][k], bool)]
                macro[k] = round(sum(vals) / len(vals), 4) if vals else None
            category_summary[cat] = {
                "tested_documents": len(cat_docs),
                "status": "preliminary_single_document" if len(cat_docs) == 1 else "evaluated",
                "macro_averages": macro,
            }

    final_out = {
        "english_documents_tested": len(en_docs),
        "tamil_documents_tested": len(ta_docs),
        "tamil_evaluation_status": "NOT APPLICABLE (0 Tamil documents in dataset)" if not ta_docs else "evaluated",
        "category_summary": category_summary,
        "per_document_results": per_doc_results,
    }
    out_path = Path("outputs/multi_document/dynamic_evaluation_results.json")
    out_path.write_text(json.dumps(final_out, indent=2), encoding="utf-8")
    print(json.dumps(final_out, indent=2))


if __name__ == "__main__":
    main()

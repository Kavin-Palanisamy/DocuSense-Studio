"""Multi-document sequential evaluation pipeline across 5 bill categories."""
import gc
import json
import os
import time
from pathlib import Path
import psutil
from paddleocr import PaddleOCR, PPStructureV3
from evaluate_accuracy import evaluate_text
from evaluate_real_world import evaluate_numeric_accuracy, normalize_text
from extract_bill_info import classify_document

CATEGORIES = ["hospital", "medical", "supermarket", "restaurant", "electricity"]
SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".pdf"}


def discover_by_category(base_dir: Path, gt_dir: Path) -> dict[str, list[dict]]:
    by_cat: dict[str, list[dict]] = {c: [] for c in CATEGORIES}
    for cat in CATEGORIES:
        cat_dir = base_dir / cat
        if not cat_dir.exists():
            continue
        for p in sorted(cat_dir.iterdir()):
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS:
                gt_path = gt_dir / f"{p.stem}.txt"
                by_cat[cat].append({
                    "file": p,
                    "stem": p.stem,
                    "category": cat,
                    "gt_path": gt_path if gt_path.exists() else None,
                })
    return by_cat


def main() -> None:
    t_start = time.perf_counter()
    by_cat = discover_by_category(Path("data/real_bills"), Path("data/ground_truth"))
    proc = psutil.Process(os.getpid())

    all_docs = [doc for docs in by_cat.values() for doc in docs]
    missing_categories = [c for c, docs in by_cat.items() if len(docs) == 0]

    print(f"Discovered {len(all_docs)} genuine document(s). Missing categories: {missing_categories}")

    category_reports: dict[str, dict] = {}
    for cat in CATEGORIES:
        if not by_cat[cat]:
            category_reports[cat] = {
                "status": "missing_documents",
                "target_count": 5,
                "available_count": 0,
                "documents": [],
            }
        else:
            category_reports[cat] = {
                "status": "evaluated",
                "target_count": 5,
                "available_count": len(by_cat[cat]),
                "documents": [],
            }

    if all_docs:
        # Sequential Model A: PP-OCRv6 Small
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
        small_init_s = round(time.perf_counter() - t0, 3)

        small_outputs = {}
        for doc in all_docs:
            t1 = time.perf_counter()
            res_list = ocr_small.predict(str(doc["file"]))
            infer_s = round(time.perf_counter() - t1, 3)
            lines = []
            for res in res_list:
                d = res.json if hasattr(res, "json") else {}
                payload = d.get("res", d) if isinstance(d, dict) else {}
                texts = payload.get("rec_texts", [])
                scores = payload.get("rec_scores", [])
                polys = payload.get("dt_polys", [])
                for i, txt in enumerate(texts):
                    lines.append({
                        "text": txt,
                        "confidence": round(float(scores[i]), 4) if i < len(scores) else None,
                        "bounding_box": polys[i].tolist() if hasattr(polys[i], "tolist") else [],
                    })
            small_outputs[str(doc["file"])] = {"inference_seconds": infer_s, "lines": lines}

        small_rss_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
        del ocr_small
        gc.collect()

        # Sequential Model B: PP-StructureV3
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

        struct_outputs = {}
        for doc in all_docs:
            t1 = time.perf_counter()
            res_list = list(struct_pipe.predict(str(doc["file"])))
            infer_s = round(time.perf_counter() - t1, 3)
            blocks = []
            tables = []
            for res in res_list:
                d = res.json if hasattr(res, "json") else {}
                payload = d.get("res", d) if isinstance(d, dict) else {}
                blocks.extend(payload.get("parsing_res_list", []))
                tables.extend(payload.get("table_res_list", []))
            struct_outputs[str(doc["file"])] = {"inference_seconds": infer_s, "blocks": blocks, "tables": tables}

        struct_rss_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
        del struct_pipe
        gc.collect()

        # Compile per-document & per-category metrics
        for doc in all_docs:
            fpath = str(doc["file"])
            cat = doc["category"]
            s_out = small_outputs[fpath]
            st_out = struct_outputs[fpath]

            pred_text_small = "\n".join(l["text"] for l in s_out["lines"])
            pred_text_struct = "\n".join((b.get("block_content") or "") for b in st_out["blocks"])
            classification = classify_document(s_out["lines"])

            doc_entry: dict = {
                "file": fpath,
                "language": "en",
                "classification": classification,
                "tamil_model_status": "NOT APPLICABLE (English-only document)",
                "models": {
                    "PP-OCRv6_small": {
                        "init_seconds": small_init_s,
                        "inference_seconds": s_out["inference_seconds"],
                        "memory_rss_mb": small_rss_mb,
                        "lines_detected": len(s_out["lines"]),
                    },
                    "PP-StructureV3": {
                        "init_seconds": struct_init_s,
                        "inference_seconds": st_out["inference_seconds"],
                        "memory_rss_mb": struct_rss_mb,
                        "layout_blocks": len(st_out["blocks"]),
                        "tables_detected": len(st_out["tables"]),
                    },
                },
            }

            if doc["gt_path"]:
                gt_text = doc["gt_path"].read_text(encoding="utf-8")
                doc_entry["models"]["PP-OCRv6_small"]["raw_metrics"] = evaluate_text(gt_text, pred_text_small)
                doc_entry["models"]["PP-OCRv6_small"]["norm_metrics"] = evaluate_text(normalize_text(gt_text), normalize_text(pred_text_small))
                doc_entry["models"]["PP-OCRv6_small"]["numeric_accuracy"] = evaluate_numeric_accuracy(gt_text, pred_text_small)
                doc_entry["models"]["PP-OCRv6_small"]["exact_match"] = normalize_text(gt_text) == normalize_text(pred_text_small)

                doc_entry["models"]["PP-StructureV3"]["raw_metrics"] = evaluate_text(gt_text, pred_text_struct)
                doc_entry["models"]["PP-StructureV3"]["norm_metrics"] = evaluate_text(normalize_text(gt_text), normalize_text(pred_text_struct))
                doc_entry["models"]["PP-StructureV3"]["numeric_accuracy"] = evaluate_numeric_accuracy(gt_text, pred_text_struct)
                doc_entry["models"]["PP-StructureV3"]["exact_match"] = normalize_text(gt_text) == normalize_text(pred_text_struct)

            category_reports[cat]["documents"].append(doc_entry)

    output = {
        "total_target_documents": 25,
        "total_available_documents": len(all_docs),
        "missing_categories": missing_categories,
        "total_pipeline_seconds": round(time.perf_counter() - t_start, 3),
        "categories": category_reports,
        "generalization_audit": {
            "invoice_specific_rules_identified": [
                "hybrid_v2.py col_index(cx) uses fixed x-pixel thresholds (215, 370, 445, 490) specific to bills.jpeg 736x736 layout.",
                "run_targeted_crops.py uses fixed crop coordinates [440, 275, 500, 315] and [222, 583, 290, 617] specific to bills.jpeg.",
                "extract_bill_info.py assumes labels 'Invoice#', 'Date', 'Invoice to:', 'Sub Total:', 'Tax:', 'Total:' appear in English.",
            ],
            "untested_categories": missing_categories,
        },
    }

    out_path = Path("outputs/multi_doc_evaluation.json")
    out_path.write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(f"Saved multi-document evaluation to {out_path} in {output['total_pipeline_seconds']}s")


if __name__ == "__main__":
    main()

"""Independent validation runner for unseen genuine documents (frozen baseline)."""
from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
import psutil

from evaluate_accuracy import evaluate_text
from evaluate_real_world import evaluate_numeric_accuracy, normalize_text
from gt_annotation_tool import validate_annotations

TARGET_CATEGORIES = [
    "medical",
    "supermarket",
    "restaurant",
    "electricity",
    "general_invoices",
]
SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp", ".pdf"}
REGRESSION_FIXTURES = ["data/real_bills/medical/bills.jpeg"]
SYNTHETIC_FIXTURES = [
    "data/samples/hospital_bill_sample.png",
    "data/real_bills/hospital/OIP (1).webp",
    "data/real_bills/restaurant/1707950853.webp",
    "data/real_bills/supermarket/grocery-cash-receipt-food-prices-america-vector-paper.webp",
]
NON_ENGLISH_EXCLUDED = [
    "data/real_bills/electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg",
]

CATEGORY_TOTAL_KEYS = {
    "general_invoices": ["grand_total", "total_amount", "amount_payable"],
    "medical": ["total_amount", "grand_total", "amount_payable"],
    "hospital": ["total_amount", "grand_total", "amount_payable"],
    "restaurant": ["total_amount", "grand_total", "amount_payable"],
    "supermarket": ["total_amount", "grand_total", "amount_payable"],
    "electricity": ["amount_payable", "total_amount", "grand_total"],
}


def _extract_predicted_total(category_extraction: dict, folder_category: str) -> float | None:
    fields = category_extraction.get("fields") or {}
    keys = CATEGORY_TOTAL_KEYS.get(folder_category, ["grand_total", "total_amount", "amount_payable"])
    for key in keys:
        val = fields.get(key)
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            return float(val)
    return None


def _normalize_str(val) -> str:
    if val is None:
        return ""
    return re.sub(r"\s+", " ", str(val).strip().lower())


def _numbers_match(expected, predicted, tol: float = 0.01) -> bool:
    if expected is None and predicted is None:
        return True
    if expected is None or predicted is None:
        return False
    try:
        return abs(float(expected) - float(predicted)) <= tol
    except (TypeError, ValueError):
        return False


def evaluate_single_prediction(
    gt_text: str,
    gt_fields: dict,
    pred_ocr_text: str,
    pred_category_extraction: dict,
    pred_financial_validation: dict,
    folder_category: str,
) -> dict:
    """Compute CER, WER, numeric accuracy, field extraction accuracy, and financial validation."""
    raw_metrics = evaluate_text(gt_text, pred_ocr_text)
    norm_metrics = evaluate_text(normalize_text(gt_text), normalize_text(pred_ocr_text))
    raw_cer, raw_wer = raw_metrics["cer"], raw_metrics["wer"]
    norm_cer, norm_wer = norm_metrics["cer"], norm_metrics["wer"]
    num_res = evaluate_numeric_accuracy(gt_text, pred_ocr_text)
    numeric_acc = num_res["accuracy"] if num_res is not None else None

    pred_fields = pred_category_extraction.get("fields") or {}
    field_checks: dict[str, bool] = {}

    # 1. Invoice / Bill / Order number
    if gt_fields.get("invoice_number") is not None:
        pred_inv = (
            pred_fields.get("invoice_number")
            or pred_fields.get("bill_number")
            or pred_fields.get("order_number")
            or pred_fields.get("receipt_number")
            or pred_fields.get("consumer_number")
        )
        field_checks["invoice_number"] = _normalize_str(gt_fields["invoice_number"]) == _normalize_str(pred_inv)

    # 2. Date
    if gt_fields.get("date") is not None:
        pred_date = (
            pred_fields.get("invoice_date")
            or pred_fields.get("date")
            or pred_fields.get("bill_date")
        )
        field_checks["date"] = _normalize_str(gt_fields["date"]) == _normalize_str(pred_date)

    # 3. Business / Merchant name
    if gt_fields.get("business_name") is not None:
        pred_biz = (
            pred_fields.get("vendor")
            or pred_fields.get("hospital_or_clinic_name")
            or pred_fields.get("restaurant_name")
            or pred_fields.get("store_name")
            or pred_fields.get("electricity_provider")
            or pred_fields.get("business_name")
        )
        field_checks["business_name"] = _normalize_str(gt_fields["business_name"]) == _normalize_str(pred_biz)

    # 4. Subtotal, Tax, Grand Total
    for key in ("subtotal", "tax"):
        if gt_fields.get(key) is not None:
            field_checks[key] = _numbers_match(gt_fields[key], pred_fields.get(key))

    if gt_fields.get("grand_total") is not None:
        pred_total = _extract_predicted_total(pred_category_extraction, folder_category)
        field_checks["grand_total"] = _numbers_match(gt_fields["grand_total"], pred_total)

    field_accuracy = (
        round(sum(1 for ok in field_checks.values() if ok) / len(field_checks), 4)
        if field_checks
        else None
    )

    fin_status = (
        pred_financial_validation.get("status")
        or (pred_category_extraction.get("validation") or {}).get("status")
    )

    return {
        "raw_cer": round(raw_cer, 4),
        "raw_wer": round(raw_wer, 4),
        "normalized_cer": round(norm_cer, 4),
        "normalized_wer": round(norm_wer, 4),
        "numeric_accuracy": numeric_acc,
        "field_checks": field_checks,
        "field_extraction_accuracy": field_accuracy,
        "total_extracted_match": field_checks.get("grand_total"),
        "financial_validation_status": fin_status,
        "financial_validation_passed": fin_status == "passed",
    }


def discover_unseen_documents(
    indep_dir: Path = Path("data/independent_bills"),
    gt_text_indep: Path = Path("data/independent_ground_truth/text"),
    gt_fields_indep: Path = Path("data/independent_ground_truth/fields"),
) -> dict[str, list[dict]]:
    by_category: dict[str, list[dict]] = {c: [] for c in TARGET_CATEGORIES}
    if not indep_dir.exists():
        return by_category

    for cat in TARGET_CATEGORIES:
        cat_dir = indep_dir / cat
        if not cat_dir.exists():
            continue
        for p in sorted(cat_dir.iterdir()):
            if not p.is_file() or p.suffix.lower() not in SUPPORTED_EXTS:
                continue
            doc_id = p.stem
            txt_p = gt_text_indep / f"{doc_id}.txt"
            fld_p = gt_fields_indep / f"{doc_id}.json"
            actual_cat = None
            lang = None
            verified = False
            if fld_p.exists():
                try:
                    meta = json.loads(fld_p.read_text(encoding="utf-8"))
                    actual_cat = meta.get("verified_category") or meta.get("category")
                    lang = meta.get("language", "en")
                    verified = bool(meta.get("verified", False))
                except json.JSONDecodeError:
                    pass
            by_category[cat].append({
                "document_id": doc_id,
                "image_path": str(p),
                "folder_category": cat,
                "actual_category": actual_cat,
                "language": lang,
                "verified": verified,
                "has_text_gt": txt_p.exists(),
                "has_fields_gt": fld_p.exists(),
            })
    return by_category


def main() -> None:
    indep_dir = Path("data/independent_bills")
    gt_text_dir = Path("data/independent_ground_truth/text")
    gt_fields_dir = Path("data/independent_ground_truth/fields")

    annotation_validation = validate_annotations(indep_dir, gt_text_dir, gt_fields_dir)
    by_cat = discover_unseen_documents(indep_dir, gt_text_dir, gt_fields_dir)
    total_unseen = sum(len(v) for v in by_cat.values())
    missing_cats = [c for c, v in by_cat.items() if len(v) == 0]

    evaluated_docs: list[dict] = []
    if total_unseen > 0:
        from run_document_intelligence_optimized import run_optimized_pipeline

        proc = psutil.Process(os.getpid())
        for cat, docs in by_cat.items():
            for d in docs:
                doc_id = d["document_id"]
                txt_p = gt_text_dir / f"{doc_id}.txt"
                fld_p = gt_fields_dir / f"{doc_id}.json"
                if not (txt_p.exists() and fld_p.exists()):
                    evaluated_docs.append({**d, "status": "SKIPPED_MISSING_GROUND_TRUTH"})
                    continue

                gt_text = "\n".join(
                    l for l in txt_p.read_text(encoding="utf-8").splitlines()
                    if not l.strip().startswith("#")
                )
                gt_fields = json.loads(fld_p.read_text(encoding="utf-8"))

                t0 = time.perf_counter()
                run_dir = run_optimized_pipeline(
                    Path(d["image_path"]),
                    output_root=Path("outputs/independent_validation/runs"),
                )
                elapsed_s = round(time.perf_counter() - t0, 3)
                rss_mb = round(proc.memory_info().rss / (1024 * 1024), 1)

                ocr_json = json.loads((run_dir / "ocr_results.json").read_text(encoding="utf-8"))
                pred_text = "\n".join(l.get("text", "") for l in ocr_json.get("lines", []))
                cat_ext = json.loads((run_dir / "category_extraction.json").read_text(encoding="utf-8"))
                fin_val = json.loads((run_dir / "financial_validation.json").read_text(encoding="utf-8"))

                metrics = evaluate_single_prediction(
                    gt_text, gt_fields, pred_text, cat_ext, fin_val, cat
                )
                evaluated_docs.append({
                    **d,
                    "status": "EVALUATED",
                    "inference_time_s": elapsed_s,
                    "rss_memory_mb": rss_mb,
                    **metrics,
                })

    report = {
        "baseline_frozen": True,
        "target_language": "en",
        "dataset_separation": {
            "regression_fixtures": REGRESSION_FIXTURES,
            "synthetic_or_illustrative_fixtures": SYNTHETIC_FIXTURES,
            "non_english_excluded": NON_ENGLISH_EXCLUDED,
            "genuine_unseen_english_count": total_unseen,
        },
        "annotation_validation": annotation_validation,
        "total_target_independent_documents": 25,
        "total_unseen_documents_available": total_unseen,
        "missing_categories": missing_cats,
        "status": "BLOCKED_NO_GENUINE_ENGLISH_DOCUMENTS" if total_unseen == 0 else "EVALUATED",
        "categories": {
            cat: {
                "target": 5,
                "available": len(docs),
                "evaluated": [e for e in evaluated_docs if e.get("folder_category") == cat],
            }
            for cat, docs in by_cat.items()
        },
    }

    out_dir = Path("outputs/independent_validation")
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "independent_results.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Independent unseen documents available: {total_unseen}/25")
    print(f"Missing categories: {missing_cats}")
    print(f"Status: {report['status']}")


if __name__ == "__main__":
    main()

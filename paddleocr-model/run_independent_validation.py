"""Independent validation runner for unseen genuine documents (frozen baseline)."""
import json
from pathlib import Path

CATEGORIES = ["medical", "supermarket", "restaurant", "electricity", "general_invoices", "hospital"]
SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp", ".pdf"}
REGRESSION_EXCLUDED = {"bills.jpeg"}


def discover_unseen_documents() -> dict:
    indep_dir = Path("data/independent_bills")
    real_dir = Path("data/real_bills")
    gt_text_indep = Path("data/independent_ground_truth/text")
    gt_fields_indep = Path("data/independent_ground_truth/fields")
    gt_text_real = Path("data/ground_truth/text")
    gt_fields_real = Path("data/ground_truth/fields")

    by_category: dict[str, list[dict]] = {c: [] for c in CATEGORIES}

    for base_dir, t_dir, f_dir in [
        (indep_dir, gt_text_indep, gt_fields_indep),
    ]:
        if not base_dir.exists():
            continue
        for cat in CATEGORIES:
            cat_dir = base_dir / cat
            if not cat_dir.exists():
                continue
            for p in sorted(cat_dir.iterdir()):
                if not p.is_file() or p.suffix.lower() not in SUPPORTED_EXTS:
                    continue
                if p.name in REGRESSION_EXCLUDED and base_dir == real_dir:
                    continue
                doc_id = p.stem
                txt_p = t_dir / f"{doc_id}.txt"
                fld_p = f_dir / f"{doc_id}.json"
                actual_cat = None
                lang = None
                if fld_p.exists():
                    meta = json.loads(fld_p.read_text(encoding="utf-8"))
                    actual_cat = meta.get("verified_category") or meta.get("document_type")
                    lang = meta.get("language")
                by_category[cat].append({
                    "document_id": doc_id,
                    "image_path": str(p),
                    "folder_category": cat,
                    "actual_category": actual_cat,
                    "language": lang,
                    "has_text_gt": txt_p.exists(),
                    "has_fields_gt": fld_p.exists(),
                })

    return by_category


def main() -> None:
    by_cat = discover_unseen_documents()
    total_unseen = sum(len(v) for v in by_cat.values())
    missing_cats = [c for c, v in by_cat.items() if len(v) == 0]

    report = {
        "baseline_frozen": True,
        "target_language": "en",
        "regression_excluded": list(REGRESSION_EXCLUDED),
        "total_target_independent_documents": 25,
        "total_unseen_documents_available": total_unseen,
        "missing_categories": missing_cats,
        "status": "BLOCKED_NO_GENUINE_ENGLISH_DOCUMENTS" if total_unseen == 0 else "EVALUATED",
        "categories": {
            cat: {
                "target": 5,
                "available": len(docs),
                "documents": docs,
            }
            for cat, docs in by_cat.items()
        },
    }

    out_path = Path("outputs/independent_validation/independent_results.json")
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Independent unseen documents available: {total_unseen}/25")
    print(f"Missing categories: {missing_cats}")
    print(f"Status: {report['status']}")


if __name__ == "__main__":
    main()

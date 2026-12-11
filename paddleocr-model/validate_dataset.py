"""Dataset validation script for document IDs, formats, transcriptions, and structured ground truth."""
import json
from collections import Counter
from pathlib import Path

CATEGORIES = ["hospital", "medical", "supermarket", "restaurant", "electricity"]
SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".pdf"}
REQUIRED_FIELDS = [
    "document_id",
    "verified_category",
    "document_type",
    "language",
    "business_name",
    "business_address",
    "bill_number",
    "bill_date",
    "customer_name",
    "items",
    "subtotal",
    "discount",
    "tax",
    "additional_charges",
    "grand_total",
]


def validate_dataset(
    real_bills_dir: Path = Path("data/real_bills"),
    gt_text_dir: Path = Path("data/ground_truth/text"),
    gt_fields_dir: Path = Path("data/ground_truth/fields"),
) -> dict:
    all_ids: list[str] = []
    documents: list[dict] = []
    category_counts: dict[str, int] = {c: 0 for c in CATEGORIES}
    missing_categories: list[str] = []

    for cat in CATEGORIES:
        cat_dir = real_bills_dir / cat
        if not cat_dir.exists():
            missing_categories.append(cat)
            continue

        files = [p for p in sorted(cat_dir.iterdir()) if p.is_file()]
        if not files:
            missing_categories.append(cat)
            continue

        for p in files:
            doc_id = p.stem
            all_ids.append(doc_id)
            ext_ok = p.suffix.lower() in SUPPORTED_EXTS
            txt_path = gt_text_dir / f"{doc_id}.txt"
            json_path = gt_fields_dir / f"{doc_id}.json"

            issues: list[str] = []
            if not ext_ok:
                issues.append(f"Unsupported image extension: {p.suffix}")
            if not txt_path.exists():
                issues.append(f"Missing transcription: {txt_path}")
            if not json_path.exists():
                issues.append(f"Missing structured ground truth: {json_path}")

            verified_category = None
            language = None
            if json_path.exists():
                try:
                    gt_obj = json.loads(json_path.read_text(encoding="utf-8"))
                    missing_keys = [k for k in REQUIRED_FIELDS if k not in gt_obj]
                    if missing_keys:
                        issues.append(f"Missing schema keys: {missing_keys}")
                    verified_category = gt_obj.get("verified_category")
                    language = gt_obj.get("language")
                    if verified_category != cat:
                        issues.append(f"Folder category '{cat}' != verified_category '{verified_category}'")
                    if language not in {"en", "ta", "en+ta"}:
                        issues.append(f"Invalid or missing language label: {language}")
                except json.JSONDecodeError as exc:
                    issues.append(f"Invalid JSON in {json_path}: {exc}")

            category_counts[cat] += 1
            documents.append({
                "document_id": doc_id,
                "folder_category": cat,
                "verified_category": verified_category,
                "language": language,
                "image_path": str(p),
                "has_text_gt": txt_path.exists(),
                "has_fields_gt": json_path.exists(),
                "valid": len(issues) == 0,
                "issues": issues,
            })

    id_counts = Counter(all_ids)
    duplicate_ids = [doc_id for doc_id, cnt in id_counts.items() if cnt > 1]
    for d in documents:
        if d["document_id"] in duplicate_ids:
            d["valid"] = False
            d["issues"].append(f"Duplicate document_id across categories: {d['document_id']}")

    report = {
        "total_documents": len(documents),
        "valid_documents": sum(1 for d in documents if d["valid"]),
        "duplicate_document_ids": duplicate_ids,
        "category_counts": category_counts,
        "missing_categories": missing_categories,
        "documents": documents,
    }

    out_path = Path("outputs/multi_document/dataset_validation.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    rep = validate_dataset()
    print(f"Total documents: {rep['total_documents']} | Valid: {rep['valid_documents']}")
    print(f"Duplicate IDs: {rep['duplicate_document_ids']}")
    print(f"Missing categories: {rep['missing_categories']}")
    for d in rep["documents"]:
        print(f"  - {d['document_id']} ({d['folder_category']}, lang={d['language']}): valid={d['valid']} issues={d['issues']}")

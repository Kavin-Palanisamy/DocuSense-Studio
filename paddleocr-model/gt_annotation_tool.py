"""Lightweight Ground Truth Annotation & Validation Tool for data/independent_bills/."""
import argparse
import json
from pathlib import Path

SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp", ".pdf"}
REQUIRED_FIELDS = [
    "document_id",
    "category",
    "invoice_number",
    "date",
    "business_name",
    "customer_name",
    "subtotal",
    "tax",
    "grand_total",
    "items",
]
NUMERIC_TOP_FIELDS = ["subtotal", "tax", "grand_total"]
NUMERIC_ITEM_FIELDS = ["quantity", "unit_price", "line_total"]


def _is_valid_number_or_null(val) -> bool:
    if val is None:
        return True
    if isinstance(val, bool):
        return False
    return isinstance(val, (int, float))


def scan_independent_bills(bills_dir: Path) -> list[dict]:
    docs = []
    if not bills_dir.exists():
        return docs
    for p in sorted(bills_dir.rglob("*")):
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS:
            docs.append({
                "document_id": p.stem,
                "category": p.parent.name,
                "image_path": p,
            })
    return docs


def generate_templates(
    bills_dir: Path = Path("data/independent_bills"),
    text_dir: Path = Path("data/independent_ground_truth/text"),
    fields_dir: Path = Path("data/independent_ground_truth/fields"),
) -> dict:
    text_dir.mkdir(parents=True, exist_ok=True)
    fields_dir.mkdir(parents=True, exist_ok=True)

    docs = scan_independent_bills(bills_dir)
    created_txt = 0
    created_json = 0

    for doc in docs:
        doc_id = doc["document_id"]
        txt_path = text_dir / f"{doc_id}.txt"
        json_path = fields_dir / f"{doc_id}.json"

        if not txt_path.exists():
            txt_path.write_text(
                f"# MANUAL TRANSCRIPTION REQUIRED FOR: {doc['image_path']}\n"
                f"# Replace these comment lines with exact visible text in reading order.\n",
                encoding="utf-8",
            )
            created_txt += 1

        if not json_path.exists():
            template = {
                "document_id": doc_id,
                "category": doc["category"],
                "invoice_number": None,
                "date": None,
                "business_name": None,
                "customer_name": None,
                "subtotal": None,
                "tax": None,
                "grand_total": None,
                "items": [
                    {
                        "description": None,
                        "quantity": None,
                        "unit_price": None,
                        "line_total": None,
                    }
                ],
                "verified": False,
            }
            json_path.write_text(json.dumps(template, indent=2), encoding="utf-8")
            created_json += 1

    return {
        "scanned_documents": len(docs),
        "created_txt_templates": created_txt,
        "created_json_templates": created_json,
    }


def validate_annotations(
    bills_dir: Path = Path("data/independent_bills"),
    text_dir: Path = Path("data/independent_ground_truth/text"),
    fields_dir: Path = Path("data/independent_ground_truth/fields"),
) -> dict:
    docs = scan_independent_bills(bills_dir)
    doc_ids = {d["document_id"] for d in docs}
    results = []

    for doc in docs:
        doc_id = doc["document_id"]
        txt_path = text_dir / f"{doc_id}.txt"
        json_path = fields_dir / f"{doc_id}.json"
        issues: list[str] = []

        if not txt_path.exists():
            issues.append("Missing text transcription (.txt)")
        else:
            raw_txt = txt_path.read_text(encoding="utf-8").strip()
            non_comment = [l for l in raw_txt.splitlines() if l.strip() and not l.strip().startswith("#")]
            if not non_comment:
                issues.append("Text transcription is empty or still an unverified template")

        if not json_path.exists():
            issues.append("Missing structured JSON (.json)")
        else:
            try:
                data = json.loads(json_path.read_text(encoding="utf-8"))
                if not isinstance(data, dict):
                    issues.append("JSON root must be an object")
                else:
                    missing = [k for k in REQUIRED_FIELDS if k not in data]
                    if missing:
                        issues.append(f"Missing required fields: {missing}")
                    for nf in NUMERIC_TOP_FIELDS:
                        if nf in data and not _is_valid_number_or_null(data[nf]):
                            issues.append(f"Invalid numeric value for '{nf}': {data[nf]!r}")
                    items = data.get("items")
                    if items is not None:
                        if not isinstance(items, list):
                            issues.append("'items' must be a list")
                        else:
                            for idx, item in enumerate(items):
                                if not isinstance(item, dict):
                                    issues.append(f"Item {idx} must be an object")
                                    continue
                                for inf in NUMERIC_ITEM_FIELDS:
                                    if inf in item and not _is_valid_number_or_null(item[inf]):
                                        issues.append(f"Invalid numeric value for items[{idx}].{inf}: {item[inf]!r}")
            except json.JSONDecodeError as exc:
                issues.append(f"Invalid JSON syntax: {exc}")

        results.append({
            "document_id": doc_id,
            "category": doc["category"],
            "valid": len(issues) == 0,
            "issues": issues,
        })

    orphan_files: list[str] = []
    if text_dir.exists():
        for p in text_dir.glob("*.txt"):
            if p.stem not in doc_ids:
                orphan_files.append(str(p))
    if fields_dir.exists():
        for p in fields_dir.glob("*.json"):
            if p.stem not in doc_ids:
                orphan_files.append(str(p))

    return {
        "total_documents": len(docs),
        "valid_documents": sum(1 for r in results if r["valid"]),
        "invalid_documents": sum(1 for r in results if not r["valid"]),
        "orphan_ground_truth_files": orphan_files,
        "documents": results,
    }


def write_readiness_report(
    report_path: Path = Path("INDEPENDENT_ANNOTATION_READINESS_REPORT.md"),
    bills_dir: Path = Path("data/independent_bills"),
    text_dir: Path = Path("data/independent_ground_truth/text"),
    fields_dir: Path = Path("data/independent_ground_truth/fields"),
) -> dict:
    gen = generate_templates(bills_dir, text_dir, fields_dir)
    val = validate_annotations(bills_dir, text_dir, fields_dir)

    md = (
        "# Independent Ground-Truth Annotation Readiness Report\n\n"
        "## 1. Dataset & Annotation Summary\n"
        f"- **Scanned Documents (`{bills_dir}`):** `{val['total_documents']}`\n"
        f"- **Valid Verified Annotations:** `{val['valid_documents']}`\n"
        f"- **Incomplete / Invalid Annotations:** `{val['invalid_documents']}`\n"
        f"- **Orphan Ground-Truth Files:** `{len(val['orphan_ground_truth_files'])}`\n"
        f"- **New Templates Generated:** `{gen['created_txt_templates']}` `.txt`, `{gen['created_json_templates']}` `.json`\n\n"
        "## 2. Manual Verification Instructions\n"
        "1. Place anonymized genuine English bills into `data/independent_bills/<category>/<doc_id>.<ext>`.\n"
        "2. Run `python gt_annotation_tool.py` to generate `.txt` and `.json` templates.\n"
        "3. Open each `.txt` template, remove comment lines, and manually transcribe all visible text in reading order.\n"
        "4. Open each `.json` template, fill in observed values (keep absent fields as `null`, never copy OCR predictions blindly), and set `\"verified\": true`.\n"
        "5. Re-run `python gt_annotation_tool.py --validate-only` until `valid_documents == total_documents`.\n"
    )
    report_path.write_text(md, encoding="utf-8")
    return {"generated": gen, "validation": val}


def main() -> int:
    parser = argparse.ArgumentParser(description="Ground Truth Annotation & Validation Tool")
    parser.add_argument("--validate-only", action="store_true", help="Validate without generating templates")
    args = parser.parse_args()

    if args.validate_only:
        res = validate_annotations()
        print(json.dumps(res, indent=2))
    else:
        res = write_readiness_report()
        print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

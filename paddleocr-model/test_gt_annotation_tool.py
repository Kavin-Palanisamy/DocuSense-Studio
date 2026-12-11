"""Unit tests for gt_annotation_tool.py."""
import json
import tempfile
import unittest
from pathlib import Path
from gt_annotation_tool import generate_templates, validate_annotations


class TestGroundTruthAnnotationTool(unittest.TestCase):
    def test_template_generation_and_non_overwrite(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bills = root / "bills"
            txt_dir = root / "txt"
            fld_dir = root / "fields"
            (bills / "medical").mkdir(parents=True)
            (bills / "medical" / "med_001.jpg").write_bytes(b"fake-img")

            res1 = generate_templates(bills, txt_dir, fld_dir)
            self.assertEqual(res1["scanned_documents"], 1)
            self.assertEqual(res1["created_txt_templates"], 1)
            self.assertEqual(res1["created_json_templates"], 1)

            data = json.loads((fld_dir / "med_001.json").read_text(encoding="utf-8"))
            self.assertEqual(data["document_id"], "med_001")
            self.assertEqual(data["category"], "medical")
            self.assertIsNone(data["grand_total"])

            # Existing files must not be overwritten
            (txt_dir / "med_001.txt").write_text("Verified Bill Text", encoding="utf-8")
            res2 = generate_templates(bills, txt_dir, fld_dir)
            self.assertEqual(res2["created_txt_templates"], 0)
            self.assertEqual((txt_dir / "med_001.txt").read_text(encoding="utf-8"), "Verified Bill Text")

    def test_validation_catches_errors_and_orphans(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bills = root / "bills"
            txt_dir = root / "txt"
            fld_dir = root / "fields"
            (bills / "restaurant").mkdir(parents=True)
            txt_dir.mkdir(parents=True)
            fld_dir.mkdir(parents=True)

            (bills / "restaurant" / "rest_001.jpg").write_bytes(b"img")
            (txt_dir / "rest_001.txt").write_text("Receipt text", encoding="utf-8")
            (fld_dir / "rest_001.json").write_text(
                json.dumps({
                    "document_id": "rest_001",
                    "category": "restaurant",
                    "invoice_number": "123",
                    "date": "2026-12-01",
                    "business_name": "Cafe",
                    "customer_name": None,
                    "subtotal": "not-a-number",
                    "tax": None,
                    "grand_total": 100.0,
                    "items": [{"description": "Tea", "quantity": True, "unit_price": 50.0, "line_total": 50.0}],
                }),
                encoding="utf-8",
            )
            # Orphan ground-truth file
            (txt_dir / "ghost_999.txt").write_text("Orphan", encoding="utf-8")

            val = validate_annotations(bills, txt_dir, fld_dir)
            self.assertEqual(val["total_documents"], 1)
            self.assertEqual(val["invalid_documents"], 1)
            self.assertEqual(len(val["orphan_ground_truth_files"]), 1)
            issues = val["documents"][0]["issues"]
            self.assertTrue(any("subtotal" in i for i in issues))
            self.assertTrue(any("quantity" in i for i in issues))

    def test_invalid_json_and_missing_fields(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bills = root / "bills"
            txt_dir = root / "txt"
            fld_dir = root / "fields"
            (bills / "supermarket").mkdir(parents=True)
            txt_dir.mkdir(parents=True)
            fld_dir.mkdir(parents=True)

            (bills / "supermarket" / "sup_001.jpg").write_bytes(b"img")
            (txt_dir / "sup_001.txt").write_text("Milk 1.80", encoding="utf-8")
            (fld_dir / "sup_001.json").write_text("{broken json", encoding="utf-8")

            val = validate_annotations(bills, txt_dir, fld_dir)
            self.assertEqual(val["invalid_documents"], 1)
            self.assertTrue(any("Invalid JSON syntax" in i for i in val["documents"][0]["issues"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)

"""Tests for unified orchestration logic in run_document_intelligence.py."""
import json
import tempfile
import unittest
from pathlib import Path
from run_document_intelligence import register_hash_and_make_outdir, validate_input


class TestUnifiedOrchestration(unittest.TestCase):
    def test_missing_file_raises(self) -> None:
        with self.assertRaises(FileNotFoundError):
            validate_input(Path("nonexistent_file.jpg"))

    def test_unsupported_extension_raises(self) -> None:
        with tempfile.NamedTemporaryFile(suffix=".txt", delete=False) as tmp:
            tmp.write(b"hello")
            p = Path(tmp.name)
        try:
            with self.assertRaises(ValueError):
                validate_input(p)
        finally:
            p.unlink(missing_ok=True)

    def test_duplicate_hash_detection(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            d1, dup1, prev1 = register_hash_and_make_outdir(root, "doc", "abcdef1234567890")
            d2, dup2, prev2 = register_hash_and_make_outdir(root, "doc", "abcdef1234567890")
            self.assertFalse(dup1)
            self.assertIsNone(prev1)
            self.assertTrue(dup2)
            self.assertEqual(prev2, str(d1))
            self.assertTrue(d1.exists() and d2.exists())

    def test_unified_bills_output_artifacts(self) -> None:
        run_dirs = sorted(Path("outputs/unified").glob("bills_*"))
        self.assertTrue(len(run_dirs) >= 1)
        latest = run_dirs[-1]
        expected_files = [
            "original_metadata.json",
            "ocr_results.json",
            "layout_results.json",
            "table_results.json",
            "reconciled_results.json",
            "extracted_bill.json",
            "field_evidence.json",
            "financial_validation.json",
            "processing_metrics.json",
            "final_report.md",
        ]
        for fname in expected_files:
            self.assertTrue((latest / fname).exists(), f"Missing {fname}")

        bill = json.loads((latest / "extracted_bill.json").read_text(encoding="utf-8"))
        self.assertEqual(len(bill["items"]), 4)
        self.assertEqual([i["quantity"] for i in bill["items"]], [1, 3, 2, 1])
        self.assertEqual([i["unit_price"] for i in bill["items"]], [50.0, 20.0, 10.0, 90.0])
        self.assertEqual([i["line_total"] for i in bill["items"]], [50.0, 60.0, 20.0, 90.0])
        self.assertEqual(bill["financial"]["subtotal"], 220.0)
        self.assertEqual(bill["financial"]["grand_total"], 220.0)

        fin = json.loads((latest / "financial_validation.json").read_text(encoding="utf-8"))
        self.assertTrue(fin["sum_matches_subtotal"])
        self.assertTrue(fin["grand_total_formula_valid"])
        self.assertEqual(fin["line_items_valid"], [True, True, True, True])


if __name__ == "__main__":
    unittest.main(verbosity=2)

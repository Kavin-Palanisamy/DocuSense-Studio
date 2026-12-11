"""Direct unit & regression tests for run_document_intelligence_optimized.py."""
import json
import tempfile
import unittest
from pathlib import Path
from run_document_intelligence import register_hash_and_make_outdir, validate_input
from run_document_intelligence_optimized import run_optimized_pipeline


class TestOptimizedPipeline(unittest.TestCase):
    def test_invalid_file_path(self) -> None:
        with self.assertRaises(FileNotFoundError):
            validate_input(Path("does_not_exist_123.jpg"))

    def test_unsupported_format(self) -> None:
        with tempfile.NamedTemporaryFile(suffix=".csv", delete=False) as tmp:
            tmp.write(b"a,b,c")
            p = Path(tmp.name)
        try:
            with self.assertRaises(ValueError):
                validate_input(p)
        finally:
            p.unlink(missing_ok=True)

    def test_empty_file_rejected(self) -> None:
        with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as tmp:
            p = Path(tmp.name)
        try:
            with self.assertRaises(ValueError):
                validate_input(p)
        finally:
            p.unlink(missing_ok=True)

    def test_duplicate_hash_detection(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            d1, dup1, _ = register_hash_and_make_outdir(root, "inv", "deadbeef12345678")
            d2, dup2, prev2 = register_hash_and_make_outdir(root, "inv", "deadbeef12345678")
            self.assertFalse(dup1)
            self.assertTrue(dup2)
            self.assertEqual(prev2, str(d1))
            self.assertTrue(d2.exists())

    def test_optimized_end_to_end_bills_jpeg(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            out_dir = run_optimized_pipeline(Path("data/real_bills/medical/bills.jpeg"), Path(tmpdir))
            required = [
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
            for f in required:
                self.assertTrue((out_dir / f).exists(), f"Missing {f}")

            bill = json.loads((out_dir / "extracted_bill.json").read_text(encoding="utf-8"))
            self.assertEqual(bill["general"]["business_name"], "Brand Name")
            self.assertEqual(bill["general"]["bill_number"], "52148")
            self.assertEqual(bill["general"]["bill_date"], "01 / 02 / 2020")
            self.assertEqual(bill["general"]["customer_name"], "Dwyane Clark")
            self.assertEqual(bill["financial"]["subtotal"], 220.0)
            self.assertEqual(bill["financial"]["tax"], 0.0)
            self.assertEqual(bill["financial"]["grand_total"], 220.0)
            self.assertIsNone(bill["financial"]["discount"])
            self.assertIsNone(bill["financial"]["additional_charges"])
            self.assertEqual([i["quantity"] for i in bill["items"]], [1, 3, 2, 1])

            tbl = json.loads((out_dir / "table_results.json").read_text(encoding="utf-8"))
            self.assertTrue(any(h["recovered_text"] == "SL" for h in tbl["recovered_headers"]))
            self.assertTrue(any(c["text"] == "1" for c in tbl["recovered_cells"]))

            fin = json.loads((out_dir / "financial_validation.json").read_text(encoding="utf-8"))
            self.assertTrue(fin["sum_matches_subtotal"])
            self.assertTrue(fin["grand_total_formula_valid"])
            self.assertEqual(fin["line_items_valid"], [True, True, True, True])


if __name__ == "__main__":
    unittest.main(verbosity=2)

"""Unit tests for run_independent_validation.py metrics and category support."""
import unittest
from run_independent_validation import TARGET_CATEGORIES, evaluate_single_prediction


class TestIndependentValidation(unittest.TestCase):
    def test_all_five_categories_configured(self) -> None:
        for cat in ("medical", "supermarket", "restaurant", "electricity", "general_invoices"):
            self.assertIn(cat, TARGET_CATEGORIES)

    def test_metrics_calculation_on_synthetic_prediction(self) -> None:
        gt_text = "ABC Medicals\nBill No: 101\nDate: 2026-12-01\nTotal: 500.00"
        gt_fields = {
            "invoice_number": "101",
            "date": "2026-12-01",
            "business_name": "ABC Medicals",
            "subtotal": None,
            "tax": None,
            "grand_total": 500.0,
        }
        pred_ext = {
            "fields": {
                "bill_number": "101",
                "date": "2026-12-01",
                "hospital_or_clinic_name": "ABC Medicals",
                "total_amount": 500.0,
            },
            "validation": {"status": "passed"},
        }
        res = evaluate_single_prediction(
            gt_text, gt_fields, gt_text, pred_ext, {"status": "passed"}, "medical"
        )
        self.assertEqual(res["raw_cer"], 0.0)
        self.assertEqual(res["raw_wer"], 0.0)
        self.assertEqual(res["numeric_accuracy"], 1.0)
        self.assertEqual(res["field_extraction_accuracy"], 1.0)
        self.assertTrue(res["total_extracted_match"])
        self.assertTrue(res["financial_validation_passed"])


if __name__ == "__main__":
    unittest.main(verbosity=2)

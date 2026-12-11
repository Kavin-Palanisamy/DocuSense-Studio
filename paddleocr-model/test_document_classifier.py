"""Unit tests for modular document classification (all 6 categories, ambiguity, and thresholds)."""
import unittest
from document_classifier import (
    BaseDocumentClassifier,
    DEFAULT_CONFIDENCE_THRESHOLD,
    classify_document_v2,
)


def lines_from_texts(texts: list[str]) -> list[dict]:
    return [{"text": t} for t in texts]


class TestDocumentClassifier(unittest.TestCase):
    def test_general_invoice(self) -> None:
        res = classify_document_v2(
            lines=lines_from_texts([
                "Brand Name", "TAX INVOICE", "Invoice# 52148", "Invoice to:",
                "Sub Total: $220.00", "Payment Info", "Terms & Conditions",
            ]),
            general_fields={"business_name": "Brand Name", "bill_number": "52148", "customer_name": "Dwyane Clark"},
            financial_fields={"subtotal": 220.0, "grand_total": 220.0},
            tables=[{"columns": [{}, {}, {}, {}], "rows": [{}]}],
        )
        self.assertEqual(res["document_type"], "general_invoice")
        self.assertFalse(res["needs_manual_review"])
        self.assertGreaterEqual(res["classification_confidence"], DEFAULT_CONFIDENCE_THRESHOLD)
        self.assertIn("matched_keywords", res["supporting_evidence"])
        self.assertIn("structural_signals", res["supporting_evidence"])

    def test_medical_bill(self) -> None:
        res = classify_document_v2(
            lines=lines_from_texts([
                "City Care Hospital", "Patient Name: Kavin", "Doctor: Dr. Mehta",
                "Consultation Fee", "Laboratory Test", "Pharmacy Tablet Rx",
            ]),
            tables=[{"columns": [{}, {}, {}], "rows": [{}]}],
        )
        self.assertEqual(res["document_type"], "medical_bill")
        self.assertFalse(res["needs_manual_review"])
        self.assertGreater(res["classification_confidence"], 0.7)

    def test_restaurant_receipt(self) -> None:
        res = classify_document_v2(
            lines=lines_from_texts([
                "Spice Garden Restaurant", "Dine-In Table No: 12", "KOT: 441",
                "Waiter: Ramesh", "Service Charge 5%", "CGST 2.5%", "SGST 2.5%",
            ]),
            tables=[{"columns": [{}, {}, {}, {}], "rows": [{}]}],
        )
        self.assertEqual(res["document_type"], "restaurant_receipt")
        self.assertFalse(res["needs_manual_review"])

    def test_supermarket_receipt(self) -> None:
        res = classify_document_v2(
            lines=lines_from_texts([
                "FreshMart Supermarket", "Cashier: Priya", "POS Terminal 04",
                "MRP 120.00", "You Saved Rs. 45.00", "Loyalty Points: 120",
            ]),
            tables=[{"columns": [{}, {}, {}], "rows": [{}]}],
        )
        self.assertEqual(res["document_type"], "supermarket_receipt")
        self.assertFalse(res["needs_manual_review"])

    def test_electricity_bill(self) -> None:
        res = classify_document_v2(
            lines=lines_from_texts([
                "State Electricity Board", "Consumer No: 9981204", "Meter No: MTR-4421",
                "Units Consumed: 245 kWh", "Tariff: Domestic", "Due Date: 25 Sep 2024",
            ]),
            tables=[],
        )
        self.assertEqual(res["document_type"], "electricity_bill")
        self.assertFalse(res["needs_manual_review"])
        self.assertIn("utility_statement_without_item_table", res["supporting_evidence"]["structural_signals"])

    def test_unsupported_unknown_document(self) -> None:
        res = classify_document_v2(
            lines=lines_from_texts([
                "Internal Office Memorandum", "Subject: Quarterly Team Outing", "Please RSVP by Friday.",
            ])
        )
        self.assertEqual(res["document_type"], "unknown_document")
        self.assertTrue(res["needs_manual_review"])
        self.assertEqual(res["classification_confidence"], 0.0)
        self.assertEqual(res["uncertainty_reason"], "no_matching_document_evidence")

    def test_ambiguous_document_triggers_manual_review(self) -> None:
        # Equal strong signals for restaurant_receipt and supermarket_receipt
        res = classify_document_v2(
            lines=lines_from_texts([
                "Restaurant", "Table No: 5", "Supermarket", "Cashier: John",
            ])
        )
        self.assertEqual(res["document_type"], "unknown_document")
        self.assertTrue(res["needs_manual_review"])
        self.assertIn("ambiguous_top_candidates", res["uncertainty_reason"])
        alt_types = {a["document_type"] for a in res["alternative_predictions"]}
        self.assertIn("restaurant_receipt", alt_types)
        self.assertIn("supermarket_receipt", alt_types)

    def test_low_confidence_below_threshold_triggers_unknown(self) -> None:
        # Single weak keyword ("discount") gives score 1.0 -> below 0.45 threshold
        res = classify_document_v2(
            lines=lines_from_texts(["Special Discount Offer Valid Today Only"])
        )
        self.assertEqual(res["document_type"], "unknown_document")
        self.assertTrue(res["needs_manual_review"])
        self.assertLess(res["classification_confidence"], DEFAULT_CONFIDENCE_THRESHOLD)

    def test_pluggable_classifier_interface(self) -> None:
        class DummyMLClassifier(BaseDocumentClassifier):
            def classify(self, lines, general_fields=None, financial_fields=None, tables=None, layout_blocks=None):
                return {
                    "document_type": "medical_bill",
                    "predicted_category": "medical_bill",
                    "classification_confidence": 0.99,
                    "supporting_evidence": {"model": "dummy_ml"},
                    "alternative_predictions": [],
                }

        res = classify_document_v2(lines=lines_from_texts(["anything"]), classifier=DummyMLClassifier())
        self.assertEqual(res["document_type"], "medical_bill")
        self.assertEqual(res["classification_confidence"], 0.99)


if __name__ == "__main__":
    unittest.main(verbosity=2)

"""Regression tests for audited document understanding & extraction improvements."""
import unittest
from dynamic_document_geometry import normalize_tokens
from dynamic_region_detection import detect_financial_fields_dynamic, detect_general_fields_dynamic
from dynamic_table_reconstruction import reconstruct_table_dynamic


def tok(text: str, x1: float, y1: float, x2: float, y2: float, conf: float = 0.98) -> dict:
    return {"text": text, "confidence": conf, "bounding_box": [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]}


class TestDocumentUnderstandingAudit(unittest.TestCase):
    def test_stacked_labels_and_generic_title_skipping(self) -> None:
        raw = [
            tok("TAX INVOICE", 300, 20, 460, 45),
            tok("Apex Medical Center", 240, 55, 520, 85),
            tok("Inv No.", 80, 120, 160, 145),
            tok("INV-904", 80, 152, 180, 177),
            tok("Invoice Date", 480, 120, 620, 145),
            tok("15 Aug 2024", 480, 152, 620, 177),
            tok("Bill To", 80, 200, 150, 225),
            tok("Anita Rao", 180, 200, 300, 225),
            tok("Total Qty: 5", 80, 500, 220, 525),
            tok("Grand Total", 480, 500, 620, 525),
            tok("₹ 1,250.00", 480, 532, 620, 557),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        gen = detect_general_fields_dynamic(tokens, [])
        fin = detect_financial_fields_dynamic(tokens)

        self.assertEqual(gen["business_name"]["value"], "Apex Medical Center")
        self.assertEqual(gen["bill_number"]["value"], "INV-904")
        self.assertEqual(gen["bill_number"]["extraction_method"], "geometry_below_neighbor")
        self.assertEqual(gen["bill_date"]["value"], "15 Aug 2024")
        self.assertEqual(gen["customer_name"]["value"], "Anita Rao")
        self.assertEqual(gen["customer_name"]["extraction_method"], "geometry_right_neighbor")
        self.assertEqual(fin["grand_total"]["value"], 1250.0)
        self.assertEqual(fin["currency"]["value"], "INR")

    def test_punctuation_and_currency_token_skipping(self) -> None:
        raw = [
            tok("Invoice No", 60, 100, 180, 125),
            tok(":", 190, 100, 200, 125),
            tok("7723", 215, 100, 280, 125),
            tok("Total:", 400, 400, 470, 425),
            tok("₹", 485, 400, 505, 425),
            tok("450.00", 515, 400, 600, 425),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        gen = detect_general_fields_dynamic(tokens, [])
        fin = detect_financial_fields_dynamic(tokens)

        self.assertEqual(gen["bill_number"]["value"], "7723")
        self.assertEqual(fin["grand_total"]["value"], 450.0)

    def test_missing_value_does_not_guess_adjacent_label(self) -> None:
        raw = [
            tok("Invoice No:", 60, 100, 180, 125),
            tok("Date:", 220, 100, 280, 125),
            tok("12 Jul 2023", 300, 100, 430, 125),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        gen = detect_general_fields_dynamic(tokens, [])

        self.assertIsNone(gen["bill_number"]["value"])
        self.assertEqual(gen["bill_number"]["validation_status"], "missing_value")
        self.assertEqual(gen["bill_date"]["value"], "12 Jul 2023")

    def test_headerless_document_returns_empty_table(self) -> None:
        raw = [
            tok("City Pharmacy", 100, 50, 300, 80),
            tok("Thank you for visiting", 100, 120, 350, 145),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        tbl = reconstruct_table_dynamic(tokens)
        self.assertEqual(tbl["columns"], [])
        self.assertEqual(tbl["rows"], [])

    def test_multiline_description_preserves_source_tokens_and_tax_evidence(self) -> None:
        raw = [
            tok("Item", 60, 200, 140, 225),
            tok("Qty", 350, 200, 400, 225),
            tok("Total", 500, 200, 580, 225),
            tok("Amoxicillin 500mg", 60, 250, 250, 275, conf=0.97),
            tok("2", 360, 250, 385, 275, conf=0.99),
            tok("120.00", 500, 250, 580, 275, conf=0.99),
            tok("Strip of 10 Capsules", 60, 285, 260, 310, conf=0.95),
            tok("CGST:", 360, 360, 430, 385, conf=0.98),
            tok("6.00", 510, 360, 570, 385, conf=0.99),
            tok("SGST:", 360, 395, 430, 420, conf=0.98),
            tok("6.00", 510, 395, 570, 420, conf=0.99),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        tbl = reconstruct_table_dynamic(tokens)
        fin = detect_financial_fields_dynamic(tokens)

        self.assertEqual(len(tbl["rows"]), 1)
        desc_cell = tbl["rows"][0]["cells"]["description"]
        self.assertEqual(desc_cell["text"], "Amoxicillin 500mg Strip of 10 Capsules")
        self.assertEqual(len(desc_cell["source_tokens"]), 2)
        self.assertEqual(fin["tax"]["value"], 12.0)
        self.assertEqual(len(fin["tax"]["evidence_tokens"]), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)

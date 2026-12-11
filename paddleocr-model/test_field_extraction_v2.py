"""Unit tests for inline/separate extraction, INR formats, tax summing, and table-summary separation."""
import unittest
from dynamic_document_geometry import normalize_tokens
from dynamic_region_detection import detect_financial_fields_dynamic, detect_general_fields_dynamic
from dynamic_table_reconstruction import reconstruct_table_dynamic


def tok(text: str, x1: float, y1: float, x2: float, y2: float, conf: float = 0.99) -> dict:
    return {"text": text, "confidence": conf, "bounding_box": [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]}


class TestFieldExtractionV2(unittest.TestCase):
    def test_inline_labels_and_inr_currencies(self) -> None:
        raw = [
            tok("HOTEL CITY LITE", 200, 40, 450, 70),
            tok("Invoice No: 7723", 480, 120, 650, 145),
            tok("Date: 12 Jul 2023", 480, 155, 650, 180),
            tok("Name: RAJNISH UPADHYAY", 60, 120, 300, 145),
            tok("Sub-Total:", 380, 420, 480, 445),
            tok("Rs. 1,329.50", 540, 420, 660, 445),
            tok("CGST:", 380, 460, 450, 485),
            tok("2.5%", 490, 460, 540, 485),
            tok("8.25", 580, 460, 640, 485),
            tok("SGST:", 380, 500, 450, 525),
            tok("2.5%", 490, 500, 540, 525),
            tok("8.25", 580, 500, 640, 525),
            tok("Service Charge:", 380, 540, 500, 565),
            tok("INR 25.00", 540, 540, 660, 565),
            tok("Net Payable: ₹1,371.00", 480, 580, 680, 610),
        ]
        tokens = normalize_tokens(raw, 768, 1024)
        gen = detect_general_fields_dynamic(tokens, [])
        fin = detect_financial_fields_dynamic(tokens)

        self.assertEqual(gen["business_name"]["value"], "HOTEL CITY LITE")
        self.assertEqual(gen["bill_number"]["value"], "7723")
        self.assertEqual(gen["bill_date"]["value"], "12 Jul 2023")
        self.assertEqual(gen["customer_name"]["value"], "RAJNISH UPADHYAY")
        self.assertEqual(fin["subtotal"]["value"], 1329.5)
        self.assertEqual(fin["tax"]["value"], 16.5)
        self.assertEqual(fin["additional_charges"]["value"], 25.0)
        self.assertEqual(fin["grand_total"]["value"], 1371.0)
        self.assertIsNone(fin["discount"]["value"])

    def test_table_summary_separation(self) -> None:
        raw = [
            tok("Item", 60, 200, 140, 225),
            tok("Price", 320, 200, 390, 225),
            tok("Qty", 450, 200, 500, 225),
            tok("Total", 580, 200, 650, 225),
            tok("Panner masala", 60, 250, 220, 275),
            tok("₹180", 320, 250, 380, 275),
            tok("01", 455, 250, 490, 275),
            tok("₹180", 580, 250, 640, 275),
            tok("Sub-Total:", 380, 320, 480, 345),
            tok("₹ 180", 580, 320, 640, 345),
            tok("CGST:", 380, 360, 450, 385),
            tok("8.25", 580, 360, 640, 385),
            tok("Total: ₹ 196.5", 500, 400, 650, 425),
        ]
        tokens = normalize_tokens(raw, 768, 1024)
        tbl = reconstruct_table_dynamic(tokens)
        self.assertEqual(len(tbl["rows"]), 1)
        self.assertEqual(tbl["rows"][0]["cells"]["description"]["text"], "Panner masala")
        self.assertEqual(len(tbl["summary_rows_separated"]), 3)

    def test_wrapped_tax_amounts_and_post_summary_rows(self) -> None:
        raw = [
            tok("Item", 60, 200, 140, 225),
            tok("Price", 320, 200, 390, 225),
            tok("Qty", 450, 200, 500, 225),
            tok("Total", 580, 200, 650, 225),
            tok("Butter Naan", 60, 250, 220, 275),
            tok("₹50", 320, 250, 380, 275),
            tok("03", 455, 250, 490, 275),
            tok("₹150", 580, 250, 640, 275),
            tok("Sub-Total:", 380, 320, 480, 345),
            tok("₹ 150", 580, 320, 640, 345),
            tok("CGST:", 380, 360, 450, 385),
            tok("2.5%", 580, 360, 640, 385),
            tok("3.75", 580, 395, 640, 415),
            tok("SGST:", 380, 430, 450, 455),
            tok("2.5%", 580, 430, 640, 455),
            tok("3.75", 580, 465, 640, 485),
        ]
        tokens = normalize_tokens(raw, 768, 1024)
        tbl = reconstruct_table_dynamic(tokens)
        fin = detect_financial_fields_dynamic(tokens)
        self.assertEqual(len(tbl["rows"]), 1)
        self.assertEqual(len(tbl["summary_rows_separated"]), 5)
        self.assertEqual(fin["tax"]["value"], 7.5)


if __name__ == "__main__":
    unittest.main(verbosity=2)

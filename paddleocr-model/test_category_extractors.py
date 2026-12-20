"""Unit tests for category-specific extractors using clearly labelled SYNTHETIC fixtures."""
import unittest
from category_extractors import (
    BaseCategoryExtractor,
    EXTRACTOR_REGISTRY,
    extract_by_category,
)
from document_classifier import classify_document_v2
from dynamic_document_geometry import normalize_tokens
from dynamic_table_reconstruction import reconstruct_table_dynamic


def syn_tok(
    text: str,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    conf: float = 0.98,
    region: str = "text",
) -> dict:
    return {
        "text": text,
        "confidence": conf,
        "layout_region": region,
        "bounding_box": [[x1, y1], [x2, y1], [x2, y2], [x1, y2]],
    }


def _items_from_table(tbl: dict) -> list[dict]:
    from dynamic_region_detection import parse_number

    out = []
    for idx, r in enumerate(tbl.get("rows", []), start=1):
        c = r["cells"]
        q_txt = c.get("quantity", {}).get("text")
        qty = int(q_txt) if q_txt and q_txt.isdigit() else None
        up = parse_number(c.get("unit_price", {}).get("text"))
        lt = parse_number(c.get("line_total", {}).get("text"))
        ok = qty is not None and up is not None and lt is not None and abs(qty * up - lt) < 1e-6
        out.append({
            "row": idx,
            "description": c.get("description", {}).get("text"),
            "quantity": qty,
            "unit_price": up,
            "line_total": lt,
            "math_valid": ok,
        })
    return out


class TestCategoryExtractors(unittest.TestCase):
    def test_all_extractors_implement_common_interface(self) -> None:
        for cat in (
            "general_invoice",
            "medical_bill",
            "restaurant_receipt",
            "supermarket_receipt",
            "electricity_bill",
            "unknown_document",
        ):
            self.assertIn(cat, EXTRACTOR_REGISTRY)
            self.assertIsInstance(EXTRACTOR_REGISTRY[cat], BaseCategoryExtractor)

    def test_synthetic_general_invoice_extractor(self) -> None:
        raw = [
            syn_tok("SYNTHETIC Acme Corp", 200, 30, 450, 60, region="header"),
            syn_tok("TAX INVOICE", 250, 65, 400, 85, region="header"),
            syn_tok("Invoice No: INV-101", 480, 100, 680, 125),
            syn_tok("Date: 10 Oct 2024", 480, 135, 680, 160),
            syn_tok("Invoice to:", 60, 100, 160, 125),
            syn_tok("Kavin P", 60, 130, 160, 155),
            syn_tok("Item", 60, 200, 140, 225, region="table"),
            syn_tok("Qty", 300, 200, 350, 225, region="table"),
            syn_tok("Rate", 420, 200, 480, 225, region="table"),
            syn_tok("Total", 560, 200, 640, 225, region="table"),
            syn_tok("Consulting", 60, 240, 200, 265, region="table"),
            syn_tok("2", 315, 240, 335, 265, region="table"),
            syn_tok("500.00", 420, 240, 490, 265, region="table"),
            syn_tok("1000.00", 560, 240, 640, 265, region="table"),
            syn_tok("Sub Total: $1000.00", 450, 320, 660, 345),
            syn_tok("Discount: $50.00", 450, 355, 660, 380),
            syn_tok("Tax: $95.00", 450, 390, 660, 415),
            syn_tok("Total: $1045.00", 450, 425, 660, 450),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        tbl = reconstruct_table_dynamic(tokens)
        items = _items_from_table(tbl)
        clf = classify_document_v2(tokens, tables=[tbl])
        self.assertEqual(clf["document_type"], "general_invoice")

        res = extract_by_category(clf, tokens, [], items=items)
        self.assertEqual(res["extractor_category"], "general_invoice")
        self.assertEqual(res["fields"]["invoice_number"], "INV-101")
        self.assertEqual(res["fields"]["vendor"], "SYNTHETIC Acme Corp")
        self.assertEqual(res["fields"]["customer"], "Kavin P")
        self.assertEqual(res["fields"]["grand_total"], 1045.0)
        self.assertEqual(res["validation"]["status"], "passed")
        self.assertIsNotNone(res["evidence"]["invoice_number"]["bbox"])
        self.assertIsNotNone(res["evidence"]["invoice_number"]["source_region"])

    def test_synthetic_medical_bill_extractor(self) -> None:
        raw = [
            syn_tok("SYNTHETIC City Care Hospital", 180, 30, 520, 60, region="header"),
            syn_tok("Patient Name: Ramesh K", 60, 100, 300, 125),
            syn_tok("Bill No: MED-882", 480, 100, 680, 125),
            syn_tok("Doctor: Dr. Mehta", 60, 135, 250, 160),
            syn_tok("Consultation Charges: Rs. 500", 60, 200, 400, 225),
            syn_tok("Medicine Charges: Rs. 1200", 60, 235, 400, 260),
            syn_tok("Laboratory Charges: Rs. 800", 60, 270, 400, 295),
            syn_tok("Other Charges: Rs. 100", 60, 305, 400, 330),
            syn_tok("Total Amount: Rs. 2600", 60, 360, 400, 385),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        clf = classify_document_v2(tokens)
        self.assertEqual(clf["document_type"], "medical_bill")

        res = extract_by_category(clf, tokens, [])
        f = res["fields"]
        self.assertEqual(f["hospital_or_clinic_name"], "SYNTHETIC City Care Hospital")
        self.assertEqual(f["patient_name"], "Ramesh K")
        self.assertEqual(f["bill_number"], "MED-882")
        self.assertEqual(f["consultation_charges"], 500.0)
        self.assertEqual(f["medicine_charges"], 1200.0)
        self.assertEqual(f["laboratory_charges"], 800.0)
        self.assertEqual(f["other_charges"], 100.0)
        self.assertEqual(f["total_amount"], 2600.0)
        self.assertEqual(res["validation"]["status"], "passed")

    def test_synthetic_restaurant_receipt_extractor(self) -> None:
        raw = [
            syn_tok("SYNTHETIC Spice Garden Restaurant", 150, 30, 550, 60, region="header"),
            syn_tok("Order No: ORD-44", 60, 100, 260, 125),
            syn_tok("Date: 12 Jul 2023", 480, 100, 680, 125),
            syn_tok("Table No: 5", 60, 135, 200, 160),
            syn_tok("KOT: 19", 480, 135, 600, 160),
            syn_tok("Item", 60, 200, 140, 225, region="table"),
            syn_tok("Qty", 300, 200, 350, 225, region="table"),
            syn_tok("Price", 420, 200, 480, 225, region="table"),
            syn_tok("Total", 560, 200, 640, 225, region="table"),
            syn_tok("Butter Naan", 60, 240, 220, 265, region="table"),
            syn_tok("3", 315, 240, 335, 265, region="table"),
            syn_tok("50.00", 420, 240, 480, 265, region="table"),
            syn_tok("150.00", 560, 240, 640, 265, region="table"),
            syn_tok("CGST: 3.75", 450, 320, 640, 345),
            syn_tok("SGST: 3.75", 450, 355, 640, 380),
            syn_tok("Total: ₹157.50", 450, 395, 640, 420),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        tbl = reconstruct_table_dynamic(tokens)
        items = _items_from_table(tbl)
        clf = classify_document_v2(tokens, tables=[tbl])
        self.assertEqual(clf["document_type"], "restaurant_receipt")

        res = extract_by_category(clf, tokens, [], items=items)
        self.assertEqual(res["fields"]["restaurant_name"], "SYNTHETIC Spice Garden Restaurant")
        self.assertEqual(res["fields"]["order_number"], "ORD-44")
        self.assertEqual(res["fields"]["tax_gst"], 7.5)
        self.assertEqual(res["fields"]["total_amount"], 157.5)
        self.assertEqual(len(res["items"]), 1)
        self.assertEqual(res["validation"]["status"], "passed")

    def test_synthetic_supermarket_receipt_extractor(self) -> None:
        raw = [
            syn_tok("SYNTHETIC FreshMart Supermarket", 150, 30, 550, 60, region="header"),
            syn_tok("Receipt No: POS-901", 60, 100, 280, 125),
            syn_tok("Date: 02 Nov 2024", 480, 100, 680, 125),
            syn_tok("Cashier: Priya", 60, 135, 220, 160),
            syn_tok("Item", 60, 200, 140, 225, region="table"),
            syn_tok("Qty", 300, 200, 350, 225, region="table"),
            syn_tok("MRP", 420, 200, 480, 225, region="table"),
            syn_tok("Amount", 560, 200, 640, 225, region="table"),
            syn_tok("Milk 1L", 60, 240, 180, 265, region="table"),
            syn_tok("2", 315, 240, 335, 265, region="table"),
            syn_tok("60.00", 420, 240, 480, 265, region="table"),
            syn_tok("120.00", 560, 240, 640, 265, region="table"),
            syn_tok("Discount: ₹10.00", 450, 320, 640, 345),
            syn_tok("GST: ₹5.00", 450, 355, 640, 380),
            syn_tok("Total: ₹115.00", 450, 395, 640, 420),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        tbl = reconstruct_table_dynamic(tokens)
        items = _items_from_table(tbl)
        clf = classify_document_v2(tokens, tables=[tbl])
        self.assertEqual(clf["document_type"], "supermarket_receipt")

        res = extract_by_category(clf, tokens, [], items=items)
        self.assertEqual(res["fields"]["store_name"], "SYNTHETIC FreshMart Supermarket")
        self.assertEqual(res["fields"]["receipt_number"], "POS-901")
        self.assertEqual(res["fields"]["discounts"], 10.0)
        self.assertEqual(res["fields"]["tax"], 5.0)
        self.assertEqual(res["fields"]["total_amount"], 115.0)
        self.assertEqual(res["validation"]["status"], "passed")

    def test_synthetic_electricity_bill_extractor(self) -> None:
        raw = [
            syn_tok("SYNTHETIC State Electricity Board", 150, 30, 560, 60, region="header"),
            syn_tok("Consumer No: 9981204", 60, 100, 320, 125),
            syn_tok("Billing Period: Aug 2024", 440, 100, 700, 125),
            syn_tok("Previous Reading: 1200", 60, 150, 320, 175),
            syn_tok("Current Reading: 1450", 60, 185, 320, 210),
            syn_tok("Units Consumed: 250", 60, 220, 320, 245),
            syn_tok("kWh Tariff: Domestic", 440, 220, 680, 245),
            syn_tok("Fixed Charges: Rs. 150.00", 60, 280, 360, 305),
            syn_tok("Energy Charges: Rs. 1250.00", 60, 315, 360, 340),
            syn_tok("Tax: Rs. 70.00", 60, 350, 360, 375),
            syn_tok("Amount Payable: Rs. 1470.00", 60, 400, 400, 425),
            syn_tok("Due Date: 25 Sep 2024", 440, 400, 700, 425),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        clf = classify_document_v2(tokens, tables=[])
        self.assertEqual(clf["document_type"], "electricity_bill")

        res = extract_by_category(clf, tokens, [])
        f = res["fields"]
        self.assertEqual(f["electricity_provider"], "SYNTHETIC State Electricity Board")
        self.assertEqual(f["consumer_number"], "9981204")
        self.assertEqual(f["billing_period"], "Aug 2024")
        self.assertEqual(f["previous_reading"], 1200.0)
        self.assertEqual(f["current_reading"], 1450.0)
        self.assertEqual(f["units_consumed"], 250.0)
        self.assertEqual(f["fixed_charges"], 150.0)
        self.assertEqual(f["energy_charges"], 1250.0)
        self.assertEqual(f["tax"], 70.0)
        self.assertEqual(f["amount_payable"], 1470.0)
        self.assertEqual(f["due_date"], "25 Sep 2024")
        self.assertEqual(res["validation"]["status"], "passed")
        self.assertTrue(res["validation"]["checks"]["readings_consistent"])
        self.assertTrue(res["validation"]["checks"]["charges_consistent"])

    def test_synthetic_missing_fields_and_discrepancies_never_invented(self) -> None:
        raw = [
            syn_tok("SYNTHETIC State Electricity Board", 150, 30, 560, 60, region="header"),
            syn_tok("Consumer No:", 60, 100, 220, 125),
            syn_tok("Due Date: 25 Sep 2024", 440, 100, 700, 125),
            syn_tok("Previous Reading: 1000", 60, 150, 320, 175),
            syn_tok("Current Reading: 1200", 60, 185, 320, 210),
            syn_tok("Units Consumed: 180", 60, 220, 320, 245),  # mismatch: 200 != 180
            syn_tok("kWh Meter No: M-1", 440, 220, 680, 245),
        ]
        tokens = normalize_tokens(raw, 800, 1000)
        clf = classify_document_v2(tokens, tables=[])
        res = extract_by_category(clf, tokens, [])

        self.assertIsNone(res["fields"]["consumer_number"])
        self.assertIsNone(res["fields"]["amount_payable"])
        self.assertTrue(res["evidence"]["consumer_number"]["needs_manual_review"])
        self.assertEqual(res["validation"]["status"], "needs_review")
        self.assertFalse(res["validation"]["checks"]["readings_consistent"])
        self.assertGreaterEqual(len(res["validation"]["discrepancies"]), 2)

    def test_synthetic_unknown_document_fallback(self) -> None:
        raw = [syn_tok("SYNTHETIC Internal Memo", 100, 50, 350, 80)]
        tokens = normalize_tokens(raw, 800, 1000)
        clf = classify_document_v2(tokens)
        self.assertEqual(clf["document_type"], "unknown_document")

        res = extract_by_category(clf, tokens, [])
        self.assertEqual(res["extractor_category"], "unknown_document")
        self.assertEqual(res["validation"]["status"], "needs_review")


if __name__ == "__main__":
    unittest.main(verbosity=2)

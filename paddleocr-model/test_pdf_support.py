"""Software tests for single-page & multi-page PDF support (synthetic fixtures only)."""
import json
import tempfile
import unittest
from pathlib import Path
import fitz
from pdf_processor import validate_and_render_pdf
from run_document_intelligence_optimized import run_optimized_pipeline


def create_synthetic_pdf(path: Path, pages_lines: list[list[str | tuple[float, str]]]) -> None:
    doc = fitz.open()
    for lines in pages_lines:
        page = doc.new_page(width=612, height=792)
        y = 72
        for entry in lines:
            if isinstance(entry, list):
                for x_pos, text in entry:
                    page.insert_text((x_pos, y), text, fontsize=14)
            else:
                page.insert_text((72, y), entry, fontsize=14)
            y += 28
    doc.save(str(path))
    doc.close()


class TestPdfSupport(unittest.TestCase):
    def test_corrupted_pdf_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp) / "corrupt.pdf"
            bad.write_bytes(b"%PDF-1.4\ngarbage-not-a-valid-pdf")
            with self.assertRaises(ValueError):
                validate_and_render_pdf(bad, Path(tmp) / "out")

    def test_page_limit_exceeded_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "twelve_pages.pdf"
            create_synthetic_pdf(p, [[f"Page {i}"] for i in range(1, 13)])
            with self.assertRaises(ValueError):
                validate_and_render_pdf(p, Path(tmp) / "out", max_pages=10)

    def test_single_page_pdf_pipeline(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pdf_path = Path(tmp) / "single.pdf"
            create_synthetic_pdf(
                pdf_path,
                [[
                    "ACME CLINIC",
                    "Invoice No: 9001",
                    "Date: 10 Dec 2026",
                    "Sub-Total: 500.00",
                    "Tax: 50.00",
                    "Total: 550.00",
                ]],
            )
            out_dir = run_optimized_pipeline(pdf_path, Path(tmp) / "out")
            meta = json.loads((out_dir / "original_metadata.json").read_text(encoding="utf-8"))
            bill = json.loads((out_dir / "extracted_bill.json").read_text(encoding="utf-8"))
            self.assertTrue(meta["is_pdf"])
            self.assertEqual(meta["page_count"], 1)
            self.assertEqual(bill["general"]["bill_number"], "9001")
            self.assertEqual(bill["financial"]["grand_total"], 550.0)

    def test_multi_page_pdf_pipeline(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pdf_path = Path(tmp) / "multi.pdf"
            create_synthetic_pdf(
                pdf_path,
                [
                    [
                        "CITY PHARMACY",
                        "Invoice No: 8821",
                        "Date: 10 Dec 2026",
                        [(72, "Item"), (260, "Price"), (360, "Qty"), (450, "Total")],
                        [(72, "Paracetamol"), (260, "50.00"), (360, "2"), (450, "100.00")],
                    ],
                    [
                        "Sub-Total: 100.00",
                        "Tax: 5.00",
                        "Grand Total: 105.00",
                    ],
                ],
            )
            out_dir = run_optimized_pipeline(pdf_path, Path(tmp) / "out")
            meta = json.loads((out_dir / "original_metadata.json").read_text(encoding="utf-8"))
            ocr = json.loads((out_dir / "ocr_results.json").read_text(encoding="utf-8"))
            bill = json.loads((out_dir / "extracted_bill.json").read_text(encoding="utf-8"))
            fin = json.loads((out_dir / "financial_validation.json").read_text(encoding="utf-8"))

            self.assertEqual(meta["page_count"], 2)
            pages_seen = sorted({l["page_number"] for l in ocr["lines"]})
            self.assertEqual(pages_seen, [1, 2])
            self.assertEqual(bill["general"]["bill_number"], "8821")
            self.assertEqual(bill["financial"]["subtotal"], 100.0)
            self.assertEqual(bill["financial"]["tax"], 5.0)
            self.assertEqual(bill["financial"]["grand_total"], 105.0)
            self.assertTrue(fin["sum_matches_subtotal"])
            self.assertTrue(fin["grand_total_formula_valid"])

    def test_password_protected_pdf_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "locked.pdf"
            doc = fitz.open()
            page = doc.new_page()
            page.insert_text((72, 72), "Secret Invoice")
            doc.save(str(p), encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="owner123", user_pw="user123")
            doc.close()
            with self.assertRaises(ValueError):
                validate_and_render_pdf(p, Path(tmp) / "out")

    def test_empty_zero_byte_pdf_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "empty.pdf"
            p.write_bytes(b"")
            with self.assertRaises(ValueError):
                validate_and_render_pdf(p, Path(tmp) / "out")

    def test_scanned_image_pdf_pipeline(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "scanned_bills.pdf"
            doc = fitz.open()
            page = doc.new_page(width=740, height=740)
            page.insert_image(page.rect, filename="data/real_bills/medical/bills.jpeg")
            doc.save(str(p))
            doc.close()

            out_dir = run_optimized_pipeline(p, Path(tmp) / "out")
            meta = json.loads((out_dir / "original_metadata.json").read_text(encoding="utf-8"))
            bill = json.loads((out_dir / "extracted_bill.json").read_text(encoding="utf-8"))
            self.assertTrue(meta["is_pdf"])
            self.assertEqual(meta["page_count"], 1)
            self.assertEqual(bill["general"]["bill_number"], "52148")
            self.assertEqual(bill["financial"]["grand_total"], 220.0)
            self.assertEqual(len(bill["items"]), 4)


if __name__ == "__main__":
    unittest.main(verbosity=2)

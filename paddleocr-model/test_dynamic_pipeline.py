"""Unit tests for dynamic geometry/table algorithms & regression test on bills.jpeg."""
import json
import time
import unittest
from pathlib import Path
from PIL import Image
from paddleocr import PaddleOCR
from dynamic_document_geometry import cluster_rows_dynamic, normalize_tokens
from dynamic_table_reconstruction import recover_missing_header_with_crop, reconstruct_table_dynamic
from dynamic_region_detection import (
    detect_financial_fields_dynamic,
    detect_general_fields_dynamic,
    parse_number,
    recover_missing_cell_with_crop,
)


def make_tok(text: str, x1: float, y1: float, x2: float, y2: float, conf: float = 0.99) -> dict:
    return {"text": text, "confidence": conf, "bounding_box": [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]}


class TestDynamicAlgorithms(unittest.TestCase):
    def test_high_res_a4_reordered_columns(self) -> None:
        # 2480x3508 A4 resolution with reordered columns: Qty | Description | Rate | Amount
        raw = [
            make_tok("Qty", 200, 800, 320, 845),
            make_tok("Description", 450, 802, 900, 847),
            make_tok("Rate", 1400, 801, 1580, 846),
            make_tok("Amount", 1800, 800, 2050, 845),
            make_tok("2", 240, 920, 280, 965),
            make_tok("Consultation", 450, 922, 850, 967),
            make_tok("500.00", 1400, 921, 1600, 966),
            make_tok("1000.00", 1800, 920, 2050, 965),
        ]
        toks = normalize_tokens(raw, 2480, 3508)
        tbl = reconstruct_table_dynamic(toks)
        self.assertEqual([c["role"] for c in tbl["columns"]], ["quantity", "description", "unit_price", "line_total"])
        self.assertEqual(len(tbl["rows"]), 1)
        row = tbl["rows"][0]["cells"]
        self.assertEqual(row["quantity"]["text"], "2")
        self.assertEqual(row["description"]["text"], "Consultation")
        self.assertEqual(row["unit_price"]["text"], "500.00")
        self.assertEqual(row["line_total"]["text"], "1000.00")

    def test_three_column_table_with_missing_cell_box(self) -> None:
        raw = [
            make_tok("Item", 100, 100, 250, 130),
            make_tok("Qty", 400, 100, 460, 130),
            make_tok("Total", 600, 100, 700, 130),
            make_tok("Lab Test", 100, 170, 260, 200),
            make_tok("800.00", 600, 170, 710, 200),
        ]
        toks = normalize_tokens(raw, 1200, 1600)
        tbl = reconstruct_table_dynamic(toks)
        self.assertEqual(len(tbl["missing_cell_boxes"]), 1)
        self.assertEqual(tbl["missing_cell_boxes"][0]["role"], "quantity")
        box = tbl["missing_cell_boxes"][0]["crop_box"]
        self.assertTrue(box[0] < 400 and box[2] > 460)

    def test_dynamic_financial_detection_1200x1600(self) -> None:
        raw = [
            make_tok("Subtotal:", 700, 1000, 860, 1030),
            make_tok("$150.00", 950, 1002, 1090, 1032),
            make_tok("Discount", 700, 1060, 850, 1090),
            make_tok("$10.00", 950, 1061, 1080, 1091),
            make_tok("Total:", 700, 1120, 820, 1150),
            make_tok("$140.00", 950, 1121, 1090, 1151),
        ]
        toks = normalize_tokens(raw, 1200, 1600)
        fin = detect_financial_fields_dynamic(toks)
        self.assertEqual(fin["subtotal"]["value"], 150.0)
        self.assertEqual(fin["discount"]["value"], 10.0)
        self.assertEqual(fin["grand_total"]["value"], 140.0)
        self.assertIsNone(fin["tax"]["value"])

    def test_missing_sl_header_and_multiline_description(self) -> None:
        raw = [
            make_tok("Particulars", 220, 100, 380, 130),
            make_tok("Rate", 500, 100, 560, 130),
            make_tok("Amount", 650, 100, 740, 130),
            # Row 1 with implicit SL '1' to the left of Particulars + wrapped line 2
            make_tok("1", 120, 160, 140, 190),
            make_tok("Blood Sugar", 220, 160, 380, 190),
            make_tok("250.00", 500, 160, 580, 190),
            make_tok("250.00", 650, 160, 740, 190),
            make_tok("Fasting Test", 220, 200, 370, 230),
            # Row 2 with implicit SL '2'
            make_tok("2", 120, 260, 140, 290),
            make_tok("CBC Panel", 220, 260, 360, 290),
            make_tok("550.00", 500, 260, 580, 290),
            make_tok("550.00", 650, 260, 740, 290),
        ]
        toks = normalize_tokens(raw, 1000, 1400)
        tbl = reconstruct_table_dynamic(toks)
        self.assertEqual(tbl["columns"][0]["role"], "sl")
        self.assertTrue(tbl["columns"][0]["header_inferred"])
        self.assertEqual(len(tbl["rows"]), 2)
        self.assertEqual(tbl["rows"][0]["cells"]["sl"]["text"], "1")
        self.assertEqual(tbl["rows"][0]["cells"]["description"]["text"], "Blood Sugar Fasting Test")
        self.assertEqual(tbl["rows"][1]["cells"]["sl"]["text"], "2")
        self.assertEqual(tbl["rows"][1]["cells"]["description"]["text"], "CBC Panel")


class TestBillsJpegRegression(unittest.TestCase):
    def test_bills_jpeg_dynamic_regression(self) -> None:
        t0 = time.perf_counter()
        img_path = Path("data/real_bills/medical/bills.jpeg")
        with Image.open(img_path) as im:
            w, h = im.size

        ocr_primary = json.loads(Path("outputs/hybrid_v2/ocr_primary.json").read_text(encoding="utf-8"))
        layout_blocks = json.loads(Path("outputs/hybrid_v2/layout_blocks.json").read_text(encoding="utf-8"))
        table_bbox = next(b["bbox"] for b in layout_blocks if b["label"] == "table")

        tokens = normalize_tokens(ocr_primary["lines"], w, h)
        general = detect_general_fields_dynamic(tokens, layout_blocks)
        financial = detect_financial_fields_dynamic(tokens)
        table = reconstruct_table_dynamic(tokens, table_bbox=table_bbox)

        self.assertEqual(general["business_name"]["value"], "Brand Name")
        self.assertEqual(general["bill_number"]["value"], "52148")
        self.assertEqual(general["bill_date"]["value"], "01 / 02 / 2020")
        self.assertEqual(general["customer_name"]["value"], "Dwyane Clark")
        self.assertEqual(financial["subtotal"]["value"], 220.0)
        self.assertEqual(financial["tax"]["value"], 0.0)
        self.assertEqual(financial["grand_total"]["value"], 220.0)

        # Recover missing Row 1 Qty dynamically using computed crop_box
        ocr_engine = PaddleOCR(
            lang="en",
            device="cpu",
            enable_mkldnn=False,
            text_detection_model_name="PP-OCRv6_small_det",
            text_recognition_model_name="PP-OCRv6_small_rec",
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
        )
        for miss in table["missing_cell_boxes"]:
            if miss["role"] == "quantity":
                rec = recover_missing_cell_with_crop(img_path, miss["crop_box"], ocr_engine, use_adaptive_thresh=True)
                if rec and rec["text"].isdigit():
                    table["rows"][miss["row"] - 1]["cells"]["quantity"] = rec

        descs = [r["cells"]["description"]["text"] for r in table["rows"]]
        qtys = [int(r["cells"]["quantity"]["text"]) for r in table["rows"]]
        prices = [parse_number(r["cells"]["unit_price"]["text"]) for r in table["rows"]]
        totals = [parse_number(r["cells"]["line_total"]["text"]) for r in table["rows"]]
        self.assertEqual(
            descs,
            [
                "Lorem Ipsum Dolor",
                "Pellentesque id neque ligula",
                "Interdum et malesuada fames",
                "Vivamus volutpat faucibus",
            ],
        )
        self.assertEqual(qtys, [1, 3, 2, 1])
        self.assertEqual(prices, [50.0, 20.0, 10.0, 90.0])
        self.assertEqual(totals, [50.0, 60.0, 20.0, 90.0])

        recovered_hdrs = []
        for mh in table.get("missing_header_boxes", []):
            rec_h = recover_missing_header_with_crop(img_path, mh["crop_box"], ocr_engine)
            if rec_h:
                recovered_hdrs.append(rec_h)

        elapsed = round(time.perf_counter() - t0, 3)
        print(f"\n[Dynamic Regression] bills.jpeg passed in {elapsed}s | descs=4/4 | qtys={qtys} | recovered_hdrs={recovered_hdrs}")


if __name__ == "__main__":
    unittest.main(verbosity=2)

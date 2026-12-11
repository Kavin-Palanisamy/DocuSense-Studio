"""Verify PaddleOCR Tamil language configuration (ta_PP-OCRv5_mobile_rec)."""
from paddleocr import PaddleOCR

ocr_ta = PaddleOCR(
    lang="ta",
    device="cpu",
    enable_mkldnn=False,
    use_doc_orientation_classify=False,
    use_doc_unwarping=False,
    use_textline_orientation=False,
)
print("Tamil OCR pipeline initialized successfully:", type(ocr_ta))

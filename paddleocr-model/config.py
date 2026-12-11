"""PaddleOCR CPU model configuration."""

OCR_CONFIG = {
    "lang": "en",
    "device": "cpu",
    "enable_mkldnn": False,
    "use_doc_orientation_classify": False,
    "use_doc_unwarping": False,
    "use_textline_orientation": False,
}

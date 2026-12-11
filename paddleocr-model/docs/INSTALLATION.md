# PaddleOCR CPU Installation Guide

- **Python:** 3.11.6 (`py -3.11 -m venv .venv`)
- **Packages:** `paddlepaddle==3.3.1`, `paddleocr==3.8.0`, `paddlex==3.8.0`, `pillow==13.0.0`
- **Important CPU Note:** Set `enable_mkldnn=False` in `config.py` to avoid the `ConvertPirAttribute2RuntimeAttribute` oneDNN PIR error in PaddlePaddle 3.3.1.

# PaddleOCR Model Evaluation Report (Initial CPU Baseline)

## 1. Environment & Hardware
- **CPU:** AMD Ryzen 3 7320U with Radeon Graphics (8 logical processors, no NVIDIA CUDA GPU)
- **Python:** 3.11.6 (`.venv`)
- **Framework:** `paddlepaddle==3.3.1` (CPU), `paddleocr==3.8.0`
- **Models Loaded:** `PP-OCRv6_medium_det`, `PP-OCRv6_medium_rec` (`lang="en"`, `device="cpu"`, `enable_mkldnn=False`)

## 2. First Real Inference Test (`data/samples/hospital_bill_sample.png`)
- **Model Init Time:** `4.523s`
- **Inference Time:** `16.752s`
- **Lines Detected:** `19`
- **Confidence Range:** `0.9616` – `1.0000`
- **Output JSON:** `outputs/sample_ocr_result.json`

## 3. Next Steps
- Expand `data/samples/` with real-world photographs (clear, blurred, rotated, low-light, photocopied) across hospital, medical shop, supermarket, restaurant, shopping, and electricity bills.
- Evaluate CER/WER against ground-truth transcriptions, test `PP-OCRv5` Tamil support, and benchmark `PP-StructureV3` for layout/table extraction.

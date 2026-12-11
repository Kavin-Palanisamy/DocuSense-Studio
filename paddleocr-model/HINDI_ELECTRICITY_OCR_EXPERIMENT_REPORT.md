# Hindi Electricity Bill OCR Experiment Report

> [!NOTE]
> **Exploratory Experiment Only:** This experiment was run separately under `outputs/exploratory_hindi/` without modifying the frozen baseline. Ground-truth drafts for `e7233e3ef37d71f22d783e20f8fd2661.jpg` remain in `data/ground_truth/drafts/` (`pending_manual_verification`), so formal CER/WER accuracy is not claimed here.

## 1. Model Configurations Tested (`e7233e3ef37d71f22d783e20f8fd2661.jpg`, `720×1280`, `hi+en`)
- **A. Frozen English (`PP-OCRv6_small_EN`):** `PP-OCRv6_small_det` + `PP-OCRv6_small_rec` (`lang="en"`, `device="cpu"`, `enable_mkldnn=False`)
- **B. Hindi Devanagari (`PP-OCRv5_hindi_HI`):** `PP-OCRv5_server_det` + `devanagari_PP-OCRv5_mobile_rec` (`lang="hi"`, `device="cpu"`, `enable_mkldnn=False`)

## 2. Performance & Recognition Comparison (Sequential CPU)

| Metric | `PP-OCRv6_small_EN` | `PP-OCRv5_hindi_HI` (`devanagari_PP-OCRv5_mobile_rec`) |
| :--- | :---: | :---: |
| **Init Time (s)** | `8.437` | `20.758` *(includes model download)* |
| **First Inference (s)** | `40.042` | `117.786` |
| **Warm Inference (s)** | **`40.583`** | `138.743` |
| **Process RSS (MB)** | `578.7` | `60.6` *(after previous GC)* |
| **Total Lines Detected** | `203` | `206` |
| **Devanagari Lines** | `0` | **`104`** |
| **Mean OCR Confidence** | `0.7318` | **`0.8700`** |

## 3. Sample Recognition Outputs
- **`PP-OCRv6_small_EN`:**
  - English: `Urjas Electricity Bill` (`0.9675`), `(GSTIN of Company:- 23AADCM7397N1ZU) (HSN Code of Electricity:- 2716) (   )` (`0.9384`).
  - Hindi: Failed (`0` Devanagari lines; Hindi replaced with empty spaces or garbled Latin like `afáe`).
- **`PP-OCRv5_hindi_HI`:**
  - English: `Urjas Electricity Bill` (`0.9971`), `CIN NO.: U40109MP2002SGC015121` (`0.9789`).
  - Hindi: `मध्यप्रदेश पश्चम क्षेन विद्युत वितशण कपनी लिमिटेड: विदधयुत देयक` (`0.9101`), `आई वी आर एस कमांक 2218514068` (`0.9128`), `सभाग का नाम` (`0.9307`), `पराना सरविंस कर्मांक` (`0.8762`).

## 4. Limitations & Next Steps
- **Latency:** `lang="hi"` defaults to `PP-OCRv5_server_det`, taking `138.743s` (~2.3 min) on CPU for a dense 206-line utility bill.
- **Small/Compressed Hindi Font:** Minor Devanagari character substitutions occur in tiny sub-headers (e.g., `पश्चम` vs `पश्चिम`, `क्षेन` vs `क्षेत्र`).
- **Next Step:** Manually verify `data/ground_truth/drafts/text/e7233e3ef37d71f22d783e20f8fd2661.txt` and `.json` before promoting to `data/independent_ground_truth/`.

# PaddleOCR Model Comparison & Evaluation Report

## 1. Small vs. Medium Comparison (CPU: AMD Ryzen 3 7320U, 8 Logical Processors)

Tested on identical input (`data/samples/hospital_bill_sample.png`, 800×620) with `device="cpu"`, `enable_mkldnn=False`, and 3 warm runs per model:

| Metric | `PP-OCRv6_small` (`small_det` + `small_rec`) | `PP-OCRv6_medium` (`medium_det` + `medium_rec`) |
| :--- | :--- | :--- |
| **Model Init Time** | `34.283s` (includes first-time download) | `1.869s` (cached) |
| **First (Cold) Inference** | `4.012s` | `15.314s` |
| **Warm Inference (Avg)** | **`3.922s`** | `15.326s` |
| **Warm Inference (Min / Max)** | `3.856s` / `3.960s` | `14.831s` / `15.736s` |
| **Lines Detected** | `19` | `19` |
| **Process Memory (RSS)** | **`400.7 MB`** | `534.2 MB` |
| **CER (Preliminary Sample)** | `0.0` (`0/248` chars) | `0.0` (`0/248` chars) |
| **WER (Preliminary Sample)** | `0.0` (`0/33` words) | `0.0` (`0/33` words) |

**Key Finding:** `PP-OCRv6_small` is **~3.9× faster** on CPU (`3.922s` vs `15.326s`) and uses **~133.5 MB less RAM** while achieving identical `0.0` CER/WER on the preliminary clean bill.

## 2. Dataset & Evaluation Framework
- **Real-world dataset directories created:** `data/real_bills/{hospital,medical,supermarket,restaurant,electricity}`, `data/ground_truth`, `data/processed`.
- **Accuracy script:** `evaluate_accuracy.py` computes exact Levenshtein **CER** and **WER** (including substitutions, deletions, and insertions).
- **Visualizations:** Saved to `visualizations/PP-OCRv6_small_sample.png` and `visualizations/PP-OCRv6_medium_sample.png`.

## 3. Tamil Language Support (`ta_PP-OCRv5_mobile_rec`)
- Verified via `test_tamil_support.py`: `PaddleOCR(lang="ta", device="cpu", enable_mkldnn=False)` officially loads **`PP-OCRv5_server_det`** + **`ta_PP-OCRv5_mobile_rec`** and initializes cleanly on CPU.
- **Note:** `PP-OCRv6` does not natively ship a Tamil recognition model; Tamil/mixed-language bills must route to the `PP-OCRv5` Tamil pipeline.

## 4. Recommended Configuration for This Computer
- **English Bills (CPU):** Use **`PP-OCRv6_small_det` + `PP-OCRv6_small_rec`** with `device="cpu"`, `enable_mkldnn=False`, and `use_doc_orientation_classify=False` for ~3.9s/image latency.
- **Tamil Bills (CPU):** Use `lang="ta"` (`ta_PP-OCRv5_mobile_rec`).
- **Next Step:** Populate `data/real_bills/` with real photographs (clear, blurred, rotated, low-light, photocopied) and `data/ground_truth/` transcriptions, then run `evaluate_accuracy.py`.

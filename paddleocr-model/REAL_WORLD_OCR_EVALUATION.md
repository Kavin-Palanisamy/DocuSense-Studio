# Real-World OCR Evaluation Report

## 1. Dataset Summary & Ground Truth
- **Tested Document:** `data/real_bills/medical/bills.jpeg` (English-only invoice, `690` characters, `114` words)
- **Verified Ground Truth:** `data/ground_truth/bills.txt` (human-verified from `bills_full_transcription_draft.txt`; previous incomplete 6-line file backed up to `data/ground_truth/bills_incomplete_backup.txt`).

## 2. Final Comparison Table (`bills.jpeg`, Sequential CPU Evaluation)

| Metric | `PP-OCRv6_small` | `PP-OCRv6_medium` | `PP-OCRv5_tamil` |
| :--- | :---: | :---: | :---: |
| **Raw CER** | **`0.1957`** (19.57%) | `0.2217` (22.17%) | **NOT APPLICABLE** (EN-only doc) |
| **Normalized CER** | **`0.1942`** (19.42%) | `0.2174` (21.74%) | **NOT APPLICABLE** (EN-only doc) |
| **Raw WER** | `0.3070` (30.70%) | **`0.2982`** (29.82%) | **NOT APPLICABLE** (EN-only doc) |
| **Normalized WER** | **`0.2982`** (29.82%) | **`0.2982`** (29.82%) | **NOT APPLICABLE** (EN-only doc) |
| **Exact Match** | `false` | `false` | **NOT APPLICABLE** |
| **Numeric Accuracy** | **`0.9259`** (25/27) | **`0.9259`** (25/27) | **NOT APPLICABLE** |
| **Model Init (s)** | `7.851` | `1.568` | `0.863` |
| **First / Warm-Up (s)** | `9.765` | `34.066` | `30.210` |
| **Warm Avg (s)** | **`9.444`** | `34.941` | `33.915` |
| **Warm Min / Max (s)** | `9.358` / `9.586` | `33.920` / `36.072` | `29.204` / `41.057` |
| **Lines Detected** | `53` | `55` | `55` |
| **Process RSS (MB)** | `395.4` | `299.9` | `56.4` |

> [!NOTE]
> The previous ~`4.80–5.19` CER and ~`5.82–6.24` WER measurements were **invalid** because they were computed against an incomplete 6-line summary (`bills_incomplete_backup.txt`). With the verified 56-line ground truth, CER dropped by ~25× to `0.1942–0.2174`. Remaining CER/WER (~19–30%) is largely driven by multi-column layout reading-order differences (table/footer columns) and tiny-font footer text.

## 3. Recommended Model
- **Recommended English CPU Model:** **`PP-OCRv6_small`** (`PP-OCRv6_small_det` + `PP-OCRv6_small_rec`).
  - **Why:** It achieved **lower CER** (`0.1942` vs `0.2174`), **identical Normalized WER** (`0.2982`), **identical Numeric Accuracy** (`0.9259` without misreading `5678` as `1478`), and **~3.7× faster warm CPU inference** (`9.444s` vs `34.941s`).
- **Tamil Documents:** Route Tamil or mixed Tamil/English documents to `PP-OCRv5_tamil` (`lang="ta"`, `ta_PP-OCRv5_mobile_rec`) and benchmark on genuine Tamil bills.

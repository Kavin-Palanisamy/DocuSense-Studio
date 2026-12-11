# OCR Error Analysis Report (`bills.jpeg`)

## 1. Invalid Baseline vs. Corrected Evaluation

| Evaluation Run | Ground Truth | `PP-OCRv6_small` Raw CER | `PP-OCRv6_medium` Raw CER | Status |
| :--- | :--- | :---: | :---: | :--- |
| **Previous (Invalid)** | `bills_incomplete_backup.txt` (6 lines, 112 chars) | `5.1875` | `4.8036` | Invalid (85% of invoice omitted from GT) |
| **Corrected (Final)** | `bills.txt` (56 lines, 690 chars, verified) | **`0.1957`** | `0.2217` | **Valid** |

## 2. Prediction Comparison & Remaining Error Sources (`bills.jpeg`)
- **Numeric Accuracy (`0.9259` for both English models):**
  - `PP-OCRv6_small`: Matched `25/27` numbers; missed only two occurrences of `"1"` (row 1 serial & Qty); correctly read `1234 5678 9012`.
  - `PP-OCRv6_medium`: Matched `25/27` numbers; missed one `"1"` (Qty) and misread `"5678"` as `"1478"`.
- **Remaining CER/WER Drivers (~19.4% CER, ~29.8% Normalized WER):**
  1. **Multi-column reading order:** Two-column header (`Location` / `Date` / `570xx59x`) and two-column footer (`Payment Info` / `Total` / `Authorised Sign`) interleave differently from top-to-bottom linear transcription.
  2. **Very small font text:** Terms & Conditions (`Lotem` vs `Lorem`, `consectatut` vs `consectetur`) and Bank Details (`Bank Detalle` / `Add your hank detalle`).
- **Tamil Model (`PP-OCRv5_tamil`):** Marked **NOT APPLICABLE** for accuracy comparison because `bills.jpeg` is an English-only document.

## 3. Evaluation & Unit Test Verification
- `test_evaluation_metrics.py`: **8/8 unit tests passed** (`0.003s`), verifying Levenshtein CER/WER, normalization, empty references, and exact multiset numeric matching.
- Visual overlays saved in `visualizations/bills_comparison_grid.png`.

## 4. Final Recommendation
Select **`PP-OCRv6_small`** for English CPU document scanning (`0.1942` Normalized CER, `0.2982` Normalized WER, `0.9259` Numeric Accuracy, `9.444s` warm inference).

# Targeted OCR Improvement Report (`bills.jpeg`)

## 1. Original Errors & Crop Coordinates
- **Target A — Row 1 Quantity (`row1_qty`):**
  - Expected: `1` | Original Full-Page OCR: **Missing** (`null`)
  - Crop Coordinates (`bills.jpeg`): `[440, 275, 500, 315]`
- **Target B — Account Name (`account_name`):**
  - Expected: `Lorem Ipsum` | Original Full-Page OCR: `Lorem lpsum` (`0.8918`)
  - Crop Coordinates (`bills.jpeg`): `[222, 583, 290, 617]`

## 2. Preprocessing & OCR Experiments (`PP-OCRv6_small`, `data/processed/targeted_crops/`)

| Variant | `row1_qty` Text | `row1_qty` Conf | `row1_qty` Match | `account_name` Text | `account_name` Match |
| :--- | :---: | :---: | :---: | :--- | :---: |
| **`original`** | `'1'` | `0.9855` | **Yes** (`0.236s`) | `'1234 5678 9012 1 Add your bank de Lerem lpsum'` | No (`0.760s`) |
| **`enlarge_2x`** | `'m'` | `0.2230` | No (`0.150s`) | `'12.34 5678 9012 Lenem lanum 1 Add your bank de'` | No (`0.818s`) |
| **`enlarge_3x`** | `''` | — | No (`0.090s`) | `'1234 5678 9012 Lerem lpsum Add your hank de'` | No (`0.957s`) |
| **`grayscale`** | `'1'` | `0.9410` | **Yes** (`0.176s`) | `'1234 5678 9012 1 Add your bank de Lerem lpsum'` | No (`0.884s`) |
| **`contrast_enhanced`** | `'1'` | `0.8287` | **Yes** (`0.180s`) | `'1234 5678 9013 Lorem lpsum Add your hrank de'` | No (`0.579s`) |
| **`adaptive_threshold`** | `'1'` | **`0.9988`** | **Yes** (`0.224s`) | `'12t4 34ta 3013 Leitmltum : Addprkankde'` | No (`0.756s`) |

## 3. Pipeline Comparison

| Pipeline | Quantity Accuracy | Account Name Accuracy | Numeric Accuracy | All 4 Line-Item Math Valid? |
| :--- | :---: | :---: | :---: | :---: |
| **A. Original Full-Page OCR** | `3/4` (`75.0%`) | `0/1` (`Lorem lpsum`) | `92.59%` (`25/27`) | No (Row 1 Qty missing) |
| **B. Original + Targeted Crop (`original`)** | **`4/4` (`100%`)** | `0/1` (uncertainty retained) | **`96.30%`** (`26/27`) | **Yes (`4/4`)** |
| **C. Original + Best Preprocessing (`adaptive_threshold` for `row1_qty`)** | **`4/4` (`100%`)** (`0.9988` conf) | `0/1` (uncertainty retained) | **`96.30%`** (`26/27`) | **Yes (`4/4`)** |

## 4. Key Findings & Remaining Limitations
- **Upscaling (`2x`/`3x`) degraded accuracy** on both `row1_qty` and `account_name`, confirming that preprocessing must be empirically validated rather than assumed helpful.
- **`row1_qty` (`1`)** was reliably recovered by both the `original` crop (`0.9855`) and `adaptive_threshold` (`0.9988`) in `~0.22–0.24s`, bringing `extract_bill_info.py` to **4/4 quantities** and **4/4 valid line-item math checks**.
- **`account_name` (`Lorem Ipsum`)** could not be cleanly isolated/corrected due to `10px` font height and tight vertical line spacing (`1234 5678 9012` above, `Add your bank details` below), so uncertainty (`Lorem lpsum`, `needs_manual_verification=True`) is preserved without guessing.

# Final Independent Dataset Readiness Report

## 1. Provenance & Eligibility Audit

| File (`data/real_bills/`) | Provenance | Decision | Reason |
| :--- | :--- | :--- | :--- |
| `electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg` | **Genuine utility bill screenshot** (MPWZ Urjas, `720×1280`, `hi+en`) | **Eligible** (copied to `data/independent_bills/electricity/`) | Authentic document; note **Hindi (`hi+en`) language limitation** with English-only `PP-OCRv6_small` |
| `hospital/OIP (1).webp` | **Illustrative software sample** (`Name: DUMMY PATIENT`, `474×640`) | **Excluded from genuine set** | Contains `DUMMY PATIENT` placeholder data; retained in `data/real_bills/hospital/` for illustrative testing |
| `restaurant/1707950853.webp` | **Illustrative digital template** (`HOTEL CITY LITE`, `768×1024`) | **Excluded from genuine set** | Clean digital mockup (`180+150=330` vs printed `Sub-Total 329.5`); retained in `data/real_bills/restaurant/` |
| `supermarket/grocery-...webp` | **Stock vector illustration** (`"dreamstime"` watermark, `675×900`) | **Excluded** | Watermarked stock vector graphic; retained in `data/real_bills/supermarket/` |
| `medical/bills.jpeg` | **Regression placeholder invoice** (`Lorem Ipsum Dolor`, `740×740`) | **Excluded (Regression-only)** | Used for baseline development/regression; genuine medical-shop receipt is **missing** |

## 2. Missing Categories & Language Limitations
- **Missing Genuine Documents:** `hospital` (`0`), `medical` (`0` — genuine medical-shop receipt missing), `supermarket` (`0`), `restaurant` (`0`).
- **Eligible Genuine Document (`1`):** `electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg` (`hi+en`).
- **Language Limitation:** `e7233e3ef37d71f22d783e20f8fd2661.jpg` contains bilingual **Hindi + English** text. Frozen `PP-OCRv6_small` (`lang="en"`) cannot evaluate Hindi recognition accuracy.

## 3. Ground-Truth & Path Verification
- `run_independent_validation.py` now reads **exclusively** from `data/independent_bills/` and `data/independent_ground_truth/` (excluding `data/real_bills/` and `bills.jpeg`).
- Drafts for all 4 candidate documents remain in `data/ground_truth/drafts/{text,fields}/` (`pending_manual_verification`) with `folder_category`, `actual_category`, and `model_predicted_category` kept separate.
- `data/independent_ground_truth/{text,fields}/` currently has `0` approved ground-truth files (`has_text_gt: false`, `has_fields_gt: false` for `e7233e3ef37d71f22d783e20f8fd2661`).

## 4. Readiness for Independent Evaluation
- **Status:** **Not ready for final multi-category independent evaluation.**
- **Action Required:**
  1. Manually verify `data/ground_truth/drafts/text/e7233e3ef37d71f22d783e20f8fd2661.txt` and `.json` and copy approved versions into `data/independent_ground_truth/{text,fields}/`.
  2. Supply genuine photographs/scans for the 4 missing categories (`hospital`, `medical` shop receipt, `supermarket`, `restaurant`).

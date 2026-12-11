# Five-Document Dataset Preparation Report

## 1. Document Inventory (`data/real_bills/`, 5 Unique Documents, 0 Duplicates)

| Category (`folder_category`) | Document ID | Format & Size | SHA-256 (12) | Actual Category | Language | Ground-Truth Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `hospital/` | `OIP (1)` | `.webp` (`474×640`) | `c6f50d452e3a` | `hospital` | `en` | **Draft created** (`pending_manual_verification`) |
| `medical/` | `bills` | `.jpeg` (`740×740`) | `0303e4ec1f43` | `general_invoice` *(regression)* | `en` | **Verified** (`bills.txt`, `bills.json`) |
| `supermarket/` | `grocery-cash-receipt-food-prices-america-vector-supermarket-paper-american-271194528` | `.webp` (`675×900`) | `7a7db55537ed` | `supermarket` | `en` | **Draft created** (`pending_manual_verification`) |
| `restaurant/` | `1707950853` | `.webp` (`768×1024`) | `1630eeefd1c1` | `restaurant` | `en` | **Draft created** (`pending_manual_verification`) |
| `electricity/` | `e7233e3ef37d71f22d783e20f8fd2661` | `.jpg` (`720×1280`) | `94ad19aee75c` | `electricity` | `hi+en` | **Draft created** (`pending_manual_verification`) |

## 2. Image Quality & Format Observations
- **`.webp` Format:** `hospital/OIP (1).webp`, `restaurant/1707950853.webp`, and `supermarket/...webp` use `.webp`. Current `SUPPORTED_EXTS` in `validate_dataset.py` and `run_independent_validation.py` must include `.webp` (or convert copies via Pillow) before running evaluation.
- **`hospital/OIP (1).webp`:** Clear English hospital bill (`Jeevan Hospital`), low resolution (`474×640`), bottom line of `Professional Fees` appears slightly cropped.
- **`restaurant/1707950853.webp`:** Clean English receipt (`HOTEL CITY LITE`) with `₹` currency; note `180 + 150 = 330` while printed `Sub-Total` is `329.5` (`329.5 + 8.25 + 8.25 = 346`).
- **`supermarket/...webp`:** Clear vector receipt (`SUPERMARKET`, `Store #123`), 13 items with `Description` + `Amount` only (no `Qty`/`Unit Price` columns) and a faint `"dreamstime"` watermark.
- **`electricity/...jpg`:** Bilingual **Hindi + English** mobile screenshot (`Urjas Electricity Bill`) with dense small Hindi labels; `[UNCERTAIN]` markers added for manual verification.

## 3. Draft Files Created (Pending Human Verification)
- **Text Drafts:** `data/ground_truth/drafts/text/` (`OIP (1).txt`, `1707950853.txt`, `grocery-...txt`, `e7233e3ef37d71f22d783e20f8fd2661.txt`)
- **Structured JSON Drafts:** `data/ground_truth/drafts/fields/` (`OIP (1).json`, `1707950853.json`, `grocery-...json`, `e7233e3ef37d71f22d783e20f8fd2661.json`)
- **Baseline Preserved:** `hybrid_v2.py`, `dynamic_document_geometry.py`, `dynamic_table_reconstruction.py`, `dynamic_region_detection.py`, `extract_bill_info.py`, and model configs were **not modified**.

## 4. Readiness for Independent Evaluation
- **Status:** Ready for **manual verification** of the 4 new text & JSON drafts.
- **Next Step:** Once you verify and approve the drafts, move them into `data/ground_truth/text/` and `data/ground_truth/fields/` (and enable `.webp` support in the runner) to execute the independent evaluation.

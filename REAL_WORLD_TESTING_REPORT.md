# DocuSense Spend — Real-World & Workflow Testing Report

**Frontend / Backend Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`  
**Python OCR Engine Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\paddleocr-model`

---

## 1. Dataset Inventory & Provenance (`paddleocr-model/data/`)

| Directory / File | Provenance Classification | Ground Truth Status |
| :--- | :--- | :--- |
| `data/real_bills/medical/bills.jpeg` | **Existing regression fixture** (not an unseen test) | Verified (`$220.00`, `data/ground_truth/fields/bills.json`) |
| `data/real_bills/electricity/e7233e3ef37d71f22d783e20f8fd2661.jpg` | **Genuine unseen bilingual (Hindi + English) bill** | Draft only (`data/ground_truth/drafts/`) |
| `data/real_bills/hospital/OIP (1).webp` | **Illustrative / stock sample** (excluded from genuine accuracy claims) | Draft only |
| `data/real_bills/restaurant/1707950853.webp` | **Illustrative / stock sample** (excluded from genuine accuracy claims) | Draft only |
| `data/real_bills/supermarket/grocery-cash-receipt-food-prices-america-vector-supermarket-paper-american-271194528.webp` | **Vector illustration template** (excluded from genuine accuracy claims) | Draft only |
| `data/independent_bills/` & `data/independent_ground_truth/` | **Empty** (0 genuine unseen English documents) | N/A |

---

## 2. Live OCR API Results Across Available Documents (`POST /api/analyze` → `GET /api/analyze/:jobId`)

| Filename | Provenance | Detected Category | Classifier Conf. | Spend Category | Detected Total | Source Field | Verified Total | Diff | Currency | Financial Validation |
| :--- | :--- | :--- | ---: | :--- | ---: | :--- | ---: | ---: | :--- | :--- |
| `bills.jpeg` | Regression fixture | `general_invoice` | `0.9625` | `other` | `220` | `grand_total` | `220` | `0` | `USD` | `passed` |
| `e7233e3ef37d71f22d783e20f8fd2661.jpg` | Genuine unseen bilingual | `electricity_bill` | `0.8894` | `utilities` | `null` *(requires manual entry)* | `amount_payable` | *unverified draft* | `null` | `INR` | `needs_review` |
| `OIP (1).webp` | Illustrative stock | `medical_bill` | `0.8654` | `healthcare` | `3650` | `total_amount` | *unverified draft* | `null` | `INR` | `needs_review` |
| `1707950853.webp` | Illustrative stock | `restaurant_receipt` | `0.7027` | `food_restaurants` | `346` | `total_amount` | *unverified draft* | `null` | `INR` | `needs_review` |
| `grocery-cash-receipt-...-271194528.webp` | Vector template | `supermarket_receipt` | `0.5531` | `groceries` | `52.79` | `total_amount` | *unverified draft* | `null` | `USD` | `needs_review` |

- **Financial Rules Verified:**
  - `general_invoice` uses `grand_total`; `electricity_bill` uses `amount_payable`; `medical_bill` / `restaurant_receipt` / `supermarket_receipt` use `total_amount`.
  - On the bilingual electricity bill (`e7233e3ef37d71f22d783e20f8fd2661.jpg`), `amount_payable` was `null` in English OCR, so `is_uncertain` was `true` — safely requiring manual user entry instead of falling back to subtotal or tax.
- **Unseen English Real-World Accuracy:** **Not yet evaluated** for `medical_bill`, `restaurant_receipt`, `supermarket_receipt`, and English `electricity_bill` because `data/independent_bills/` currently has 0 genuine unseen English documents.

---

## 3. Automated Workflow, Test & Build Verification

- **Backend Unit Test (`paddleOcrService.test.ts`):** `1/1` passed.
- **Backend Production Build (`tsc`):** Passed (`exit code 0`).
- **Frontend Unit Tests (`analyzeApi.test.ts` + `spendPlatform.test.ts`):** `8/8` passed (covering total mapping, missing amounts, INR formatting, manual correction, IndexedDB repository contract CRUD, duplicate detection, category memory, budget thresholds/deduplication, recurring >=3 observations, unusually large expenses, and empty dashboard).
- **Frontend Production Build (`tsc -b && vite build`):** Passed (`✓ built in 1.60s`).
- **Python OCR Unit Tests:** `36/36` passed in `0.123s`.

---

## 4. Browser UI Testing Status & Manual Verification Procedure

- **Automated Browser Status:** **Blocked** — Chrome DevTools could not connect (`Could not find DevToolsActivePort for chrome at C:\Users\kavin\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`). Browser UI interactions are therefore **not** claimed as browser-tested.
- **Manual Browser Test Procedure (with servers running at `http://localhost:5173` and `http://localhost:3001`):**
  1. Open `http://localhost:5173/` → confirm Overview empty state (`₹0.00`, `0` transactions) and local storage badge.
  2. Go to **Add Expense** → upload `bills.jpeg` → verify `DETECTED TOTAL` (`$220.00`), edit amount or confirm → click **Confirm & Add Expense**.
  3. Refresh the page (`F5`) → verify the expense persists in **Overview** and **Transactions**, open **Details** to confirm the original receipt image renders from IndexedDB.
  4. Re-upload `bills.jpeg` → verify the **Accidental Duplicate Upload Warning** appears before saving.
  5. Test **Edit**, **Delete** (with confirmation modal), **Categories** (rename/reassign), **Settings** (budget `75, 90, 100` thresholds + CSV/JSON export), and mobile/tablet responsive drawer.

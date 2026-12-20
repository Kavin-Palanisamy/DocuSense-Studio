# DocuSense Spend — Expense Intelligence Report

**Frontend Directory:** `C:\Users\kavin\.gemini\antigravity\scratch\doc-intelligence-studio`

---

## 1. Intelligent Features Implemented (100% Real-Data Derived)

### A. Smart Spending Insights (`src/services/spendingAnalytics.ts`)
- Dynamically computes **Average Daily Spending**, **Largest Expense This Month**, **Highest & Second-Highest Categories**, **Period-over-Period Comparison** (using equivalent previous date ranges, only generated when previous-period data exists), **Unusually Large Expenses**, and **Budget Alerts**.
- Returns an empty list when insufficient transactions exist (never hardcodes or invents insights).

### B. Intelligent Monthly Budget & Alert Deduplication
- Supports configurable warning thresholds (`alertThresholds: [75, 90, 100]` by default, editable in `SettingsPage.tsx`).
- Computes `highestTriggeredThreshold`, `alertKey` (`YYYY-MM:threshold`), and `isAlertDismissed` (`dismissBudgetAlert` in `SpendContext.tsx`) so dismissing an alert prevents repeated popups on every dashboard refresh until a higher threshold or new month is reached.

### C. Recurring Expense Detection (`identifyPossibleRecurring`)
- Requires **at least 3 observations** across distinct dates (`minObservations = 3`) with similar amounts (±15% band).
- Classifies cadence (`weekly` 5–9 days, `monthly` 25–35 days, `yearly` 350–380 days, or `periodic`).
- Displays `"Possible recurring expense detected."` (never auto-labels as a confirmed subscription) and provides **Confirm** / **Dismiss** actions persisted in `SpendSettings.recurringDecisions`.

### D. Duplicate Expense Detection (`src/services/duplicateDetection.ts`)
- Differentiates **Accidental Duplicate Upload** (`duplicateType: 'exact_file_hash'` via SHA-256) from **Possible Repeated Purchase** (`duplicateType: 'repeated_purchase'` via merchant + date + amount).
- Warns the user before confirmation without auto-rejecting.

### E. Unusually Large Expense Detection (`identifyUnusuallyLargeExpenses`)
- Compares transactions against the user's **own historical median** transaction amount (requires `>= 3` transactions; flags `>= 2.0x` median) rather than arbitrary fixed thresholds.

### F. Category Intelligence & User Correction Memory (`src/services/categoryMapping.ts`)
- Maps `supermarket_receipt` → `groceries`, `restaurant_receipt` → `food_restaurants`, `medical_bill` → `healthcare`, `electricity_bill` → `utilities`, and `general_invoice` keywords to `travel` / `entertainment` / `shopping` / `other`.
- Persists user corrections in `SpendSettings.merchantCategoryOverrides` (`SpendContext.tsx`) so future scans for the same merchant preserve the user's chosen category.

---

## 2. Automated Unit Test Results

- **Frontend Unit Tests (`.\server\node_modules\.bin\tsx --test src/services/analyzeApi.test.ts src/services/spendPlatform.test.ts`):** **8/8 passed** (0 failed).
- **Backend Unit Test (`npx tsx --test src/services/paddleOcrService.test.ts`):** **1/1 passed**.
- **Python OCR Unit Tests (`test_evaluation_metrics.py`, `test_field_extraction_v2.py`, `test_document_understanding_audit.py`, `test_document_classifier.py`, `test_category_extractors.py`, `test_gt_annotation_tool.py`):** **36/36 passed** in `0.123s`.

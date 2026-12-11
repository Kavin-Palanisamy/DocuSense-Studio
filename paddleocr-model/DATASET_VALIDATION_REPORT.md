# Dataset Validation Report

## 1. Documented Dataset Structure
- **Images:** `data/real_bills/{hospital,medical,supermarket,restaurant,electricity}/<document_id>.<ext>`
- **Text Ground Truth:** `data/ground_truth/text/<document_id>.txt`
- **Structured Ground Truth:** `data/ground_truth/fields/<document_id>.json` (validated against `data/ground_truth/schema.json`)

## 2. Validation Results (`validate_dataset.py`)
- **Total Documents Found:** `1`
- **Valid Documents:** `1` (`bills` in `medical/`, `language="en"`)
- **Duplicate Document IDs:** `0` (`[]`)
- **Missing Categories (`0` documents each):** `hospital`, `supermarket`, `restaurant`, `electricity`

## 3. Output Artifacts
- `data/ground_truth/schema.json`
- `data/ground_truth/text/bills.txt`
- `data/ground_truth/fields/bills.json`
- `outputs/multi_document/dataset_validation.json`

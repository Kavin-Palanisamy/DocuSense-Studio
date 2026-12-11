# Independent Ground-Truth Annotation Readiness Report

## 1. Dataset & Annotation Summary
- **Scanned Documents (`data\independent_bills`):** `0`
- **Valid Verified Annotations:** `0`
- **Incomplete / Invalid Annotations:** `0`
- **Orphan Ground-Truth Files:** `0`
- **New Templates Generated:** `0` `.txt`, `0` `.json`

## 2. Manual Verification Instructions
1. Place anonymized genuine English bills into `data/independent_bills/<category>/<doc_id>.<ext>`.
2. Run `python gt_annotation_tool.py` to generate `.txt` and `.json` templates.
3. Open each `.txt` template, remove comment lines, and manually transcribe all visible text in reading order.
4. Open each `.json` template, fill in observed values (keep absent fields as `null`, never copy OCR predictions blindly), and set `"verified": true`.
5. Re-run `python gt_annotation_tool.py --validate-only` until `valid_documents == total_documents`.

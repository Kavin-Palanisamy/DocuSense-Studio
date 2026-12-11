"""Dynamic table reconstruction supporting missing headers, implicit SL, multi-line rows, and arbitrary resolutions."""
import re
from pathlib import Path
import numpy as np
from PIL import Image
from dynamic_document_geometry import cluster_rows_dynamic, estimate_median_line_height

COLUMN_PATTERNS = {
    "sl": r"^(?:sl\.?|s\.?\s*no\.?|sr\.?\s*no\.?|serial(?:\s*no\.?)?|no\.?|#)$",
    "description": r"(?:item|desc|particulars|service|product|medicine|test)",
    "unit_price": r"(?:price|rate|unit\s*price|mrp)",
    "quantity": r"(?:qty\.?|quantity|units?)",
    "line_total": r"(?:total|amount|amt|net)",
}


def classify_header_token(text: str) -> str | None:
    cleaned = text.strip().lower()
    for role, pat in COLUMN_PATTERNS.items():
        if re.search(pat, cleaned, re.IGNORECASE):
            return role
    return None


SUMMARY_ROW_PATTERN = re.compile(
    r"(?:sub[\s-]*total|subtotal|cgst|sgst|igst|gst|tax|discount|service\s*charge|grand\s*total|total\s*bill|amount\s*payable|net\s*payable|mode\s*:|balance|paid|^total\s*:)",
    re.IGNORECASE,
)


def _is_summary_row(row_tokens: list[dict]) -> bool:
    joined = " ".join(t["text"] for t in row_tokens)
    return bool(SUMMARY_ROW_PATTERN.search(joined))


def _is_serial_token(text: str) -> bool:
    return bool(re.match(r"^\d{1,3}\.?$", text.strip()))


def recover_missing_header_with_crop(
    image_path: Path,
    crop_box: list[int],
    ocr_engine,
) -> dict | None:
    """Crop a geometrically inferred missing header region and run PP-OCRv6 Small."""
    img = Image.open(image_path).convert("RGB").crop(tuple(crop_box))
    res_list = ocr_engine.predict(np.array(img))
    for res in res_list:
        rd = res.json if hasattr(res, "json") else {}
        payload = rd.get("res", rd) if isinstance(rd, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        if texts:
            return {
                "recovered_text": " ".join(texts).strip(),
                "confidence": round(float(scores[0]), 4) if scores else None,
                "crop_box": crop_box,
                "source": "dynamic_header_crop_PP-OCRv6_small",
            }
    return None


def reconstruct_table_dynamic(tokens: list[dict], table_bbox: list[float] | None = None) -> dict:
    """Reconstruct table columns & rows dynamically, inferring missing SL columns and merging multi-line descriptions."""
    if not tokens:
        return {"method": "dynamic_header_center_clustering", "columns": [], "rows": [], "missing_cell_boxes": [], "recovered_headers": []}

    med_h = estimate_median_line_height(tokens)
    if table_bbox:
        tx1, ty1, tx2, ty2 = table_bbox
        pad = max(4.0, med_h * 0.5)
        in_table = [
            t for t in tokens
            if (tx1 - pad) <= t["cx"] <= (tx2 + pad) and (ty1 - pad) <= t["cy"] <= (ty2 + pad)
        ]
    else:
        in_table = list(tokens)

    rows = cluster_rows_dynamic(in_table)
    if not rows:
        return {"method": "dynamic_header_center_clustering", "columns": [], "rows": [], "missing_cell_boxes": [], "recovered_headers": []}

    # Detect header row: row with maximum semantic column matches
    header_idx = 0
    best_hits = -1
    for idx, r in enumerate(rows):
        hits = sum(1 for t in r if classify_header_token(t["text"]) is not None)
        if hits > best_hits:
            best_hits = hits
            header_idx = idx

    min_header_hits = 1 if table_bbox is not None else 2
    if best_hits < min_header_hits:
        return {
            "method": "dynamic_header_center_clustering_v2",
            "columns": [],
            "rows": [],
            "summary_rows_separated": [],
            "missing_cell_boxes": [],
            "missing_header_boxes": [],
            "serial_validation": {"has_serial_column": False, "values": [], "missing_rows": []},
        }

    header_row = rows[header_idx]
    header_y1 = min(t["y1"] for t in header_row)
    header_y2 = max(t["y2"] for t in header_row)

    columns = []
    for col_i, h_tok in enumerate(header_row):
        role = classify_header_token(h_tok["text"]) or f"col_{col_i}"
        columns.append({
            "index": col_i,
            "role": role,
            "header_text": h_tok["text"],
            "header_inferred": False,
            "cx": h_tok["cx"],
            "x1": h_tok["x1"],
            "x2": h_tok["x2"],
        })

    # Detect implicit serial-number column if 'sl' header was missed by OCR
    data_rows_raw = rows[header_idx + 1:]
    has_sl = any(c["role"] == "sl" for c in columns)
    desc_col = next((c for c in columns if c["role"] == "description"), None)
    missing_header_boxes = []

    if not has_sl and desc_col is not None:
        left_margin_serials = [
            t for r in data_rows_raw for t in r
            if t["x2"] < (desc_col["x1"] - med_h * 0.4) and _is_serial_token(t["text"])
        ]
        if len(left_margin_serials) >= 2:
            sl_x1 = min(t["x1"] for t in left_margin_serials)
            sl_x2 = max(t["x2"] for t in left_margin_serials)
            sl_cx = (sl_x1 + sl_x2) / 2.0
            sl_col = {
                "index": 0,
                "role": "sl",
                "header_text": None,
                "header_inferred": True,
                "cx": sl_cx,
                "x1": sl_x1,
                "x2": sl_x2,
            }
            columns.insert(0, sl_col)
            for idx, c in enumerate(columns):
                c["index"] = idx
            pad_x = max(8.0, med_h * 0.8)
            pad_y = max(4.0, med_h * 0.4)
            missing_header_boxes.append({
                "role": "sl",
                "crop_box": [
                    int(max(0, sl_x1 - pad_x)),
                    int(max(0, header_y1 - pad_y)),
                    int(sl_x2 + pad_x),
                    int(header_y2 + pad_y),
                ],
            })

    structured_rows: list[dict] = []
    summary_rows: list[dict] = []
    missing_cell_boxes: list[dict] = []

    has_non_sl_left_of_desc = bool(
        desc_col and any(c["role"] != "sl" and c["x2"] < desc_col["x1"] for c in columns)
    )
    in_summary_section = False
    for r in data_rows_raw:
        if _is_summary_row(r):
            in_summary_section = True
            summary_rows.append({"tokens": [t["text"] for t in r]})
            continue
        if in_summary_section:
            # Any trailing numeric-only / wrapped tax-amount row after a summary anchor belongs to summary
            has_alpha_desc = any(re.search(r"[a-zA-Z]{3,}", t["text"]) for t in r)
            if not has_alpha_desc:
                summary_rows.append({"tokens": [t["text"] for t in r]})
                continue
        row_y1 = min(t["y1"] for t in r)
        row_y2 = max(t["y2"] for t in r)
        row_cells: dict[str, dict] = {
            c["role"]: {"text": None, "confidence": None, "bbox": None}
            for c in columns
        }

        for tok in r:
            # If this token is strictly left of description and no non-SL column sits there, assign to sl/unknown
            if desc_col and not has_non_sl_left_of_desc and tok["x2"] < (desc_col["x1"] - med_h * 0.4):
                sl_target = next((c for c in columns if c["role"] == "sl"), None)
                if sl_target and _is_serial_token(tok["text"]):
                    target_role = "sl"
                else:
                    target_role = "unknown"
            else:
                non_sl_cols = [c for c in columns if c["role"] != "sl"] or columns
                nearest_col = min(non_sl_cols, key=lambda c: abs(tok["cx"] - c["cx"]))
                target_role = nearest_col["role"]

            if target_role == "unknown":
                row_cells.setdefault("unknown", {"text": None, "confidence": None, "bbox": None})

            if row_cells[target_role]["text"] is None:
                row_cells[target_role] = {
                    "text": tok["text"],
                    "confidence": tok.get("confidence"),
                    "bbox": tok.get("bounding_box"),
                    "source_tokens": [{
                        "text": tok["text"],
                        "confidence": tok.get("confidence"),
                        "bbox": tok.get("bounding_box"),
                    }],
                }
            else:
                row_cells[target_role]["text"] += " " + tok["text"]
                row_cells[target_role].setdefault("source_tokens", []).append({
                    "text": tok["text"],
                    "confidence": tok.get("confidence"),
                    "bbox": tok.get("bounding_box"),
                })

        # Multi-line description continuation check:
        # Row has description text ONLY (no price, no total, no qty, no sl)
        has_numeric_cols = any(
            row_cells.get(k, {}).get("text") is not None
            for k in ("unit_price", "line_total", "quantity", "sl")
        )
        if not has_numeric_cols and row_cells.get("description", {}).get("text") and structured_rows:
            prev_desc = structured_rows[-1]["cells"]["description"]
            cont_text = row_cells["description"]["text"]
            prev_desc["text"] = f"{prev_desc['text']} {cont_text}".strip() if prev_desc.get("text") else cont_text
            prev_desc.setdefault("source_tokens", []).extend(row_cells["description"].get("source_tokens", []))
            structured_rows[-1]["y_bounds"][1] = row_y2
            continue

        row_idx = len(structured_rows) + 1
        for c in columns:
            role = c["role"]
            if row_cells[role]["text"] is None and role != "sl":
                pad_x = max(10.0, (c["x2"] - c["x1"]) * 0.5)
                pad_y = max(8.0, (row_y2 - row_y1) * 0.6)
                missing_cell_boxes.append({
                    "row": row_idx,
                    "role": role,
                    "crop_box": [
                        int(max(0, c["x1"] - pad_x)),
                        int(max(0, row_y1 - pad_y)),
                        int(c["x2"] + pad_x),
                        int(row_y2 + pad_y),
                    ],
                })

        structured_rows.append({"row_index": row_idx, "cells": row_cells, "y_bounds": [row_y1, row_y2]})

    # Serial number consistency check
    serials = [r["cells"].get("sl", {}).get("text") for r in structured_rows]
    serial_validation = {
        "has_serial_column": any(c["role"] == "sl" for c in columns),
        "values": serials,
        "missing_rows": [i + 1 for i, s in enumerate(serials) if s is None],
    }

    return {
        "method": "dynamic_header_center_clustering_v2",
        "header_row_index": header_idx,
        "columns": columns,
        "rows": structured_rows,
        "summary_rows_separated": summary_rows,
        "missing_cell_boxes": missing_cell_boxes,
        "missing_header_boxes": missing_header_boxes,
        "serial_validation": serial_validation,
    }

"""Dynamic financial & general region detection with inline and spatial label-value support."""
import re
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from dynamic_document_geometry import find_below_neighbor, find_right_neighbor

FINANCIAL_LABELS = {
    "subtotal": r"(?:sub[\s-]*total|subtotal)",
    "discount": r"(?:discount|disc\.?)",
    "tax": r"(?:^|\b)(?:tax|cgst|sgst|igst|gst|vat)\b",
    "additional_charges": r"(?:shipping|delivery|service\s*charge|additional\s*charges?)",
    "grand_total": r"(?:grand\s*total|total\s*bill\s*amount|amount\s*payable|net\s*payable|total\s*amount|net\s*amount|^total\b(?!\s*(?:qty|quantity|items?|units?)))",
}

GENERAL_LABELS = {
    "bill_number": r"(?:invoice\s*(?:no\.?|number|#)|inv\.?\s*(?:no\.?|#)|bill\s*(?:no\.?|number|id|#)|receipt\s*(?:no\.?|#)|order\s*(?:no\.?|#)|admission\s*no)",
    "bill_date": r"(?:^|\b)(?:bill\s*date|invoice\s*date|issue\s*date|billing\s*date|dated|date)\b",
    "customer_anchor": r"(?:invoice\s*to|billed\s*to|bill\s*to|sold\s*to|ship\s*to|patient\s*name|customer\s*name|client\s*name|^customer\b|^name\b)",
}

GENERIC_TITLE_RE = re.compile(
    r"^(?:tax\s+invoice|invoice|receipt|cash\s+memo|bill|original|duplicate|copy|page\s+\d+)$",
    re.IGNORECASE,
)

CURRENCY_PATTERNS = [
    ("INR", re.compile(r"(?:₹|\brs\.?\b|\binr\b)", re.IGNORECASE)),
    ("USD", re.compile(r"(?:\$|\busd\b)", re.IGNORECASE)),
    ("EUR", re.compile(r"(?:€|\beur\b)", re.IGNORECASE)),
    ("GBP", re.compile(r"(?:£|\bgbp\b)", re.IGNORECASE)),
]

CURRENCY_NUM_RE = r"(?:₹|rs\.?|inr|\$)?\s*(\d+(?:,\d{3})*(?:\.\d+)?)"


def parse_number(text: str | None) -> float | None:
    if not text:
        return None
    # Prefer non-percentage money values if both percentage and amount appear on the same line
    cleaned = re.sub(r"\d+(?:\.\d+)?\s*%", "", text)
    m = re.search(CURRENCY_NUM_RE, cleaned, re.IGNORECASE)
    if not m:
        m = re.search(r"(\d+(?:,\d{3})*(?:\.\d+)?)", text)
    return float(m.group(1).replace(",", "")) if m else None


def extract_inline_after_label(text: str, label_pattern: str) -> str | None:
    m = re.search(rf"{label_pattern}\s*[:#-]?\s*(.+)$", text.strip(), re.IGNORECASE)
    if not m:
        return None
    val = m.group(1).strip(" :#-")
    if not val or re.fullmatch(r"[\s.:#-]+", val):
        return None
    return val


def _is_any_known_label(text: str) -> bool:
    stripped = text.strip()
    return any(re.search(p, stripped, re.IGNORECASE) for p in GENERAL_LABELS.values()) or any(
        re.search(p, stripped, re.IGNORECASE) for p in FINANCIAL_LABELS.values()
    )


def detect_currency_dynamic(tokens: list[dict]) -> dict:
    for code, pat in CURRENCY_PATTERNS:
        for t in tokens:
            if pat.search(t["text"]):
                return {
                    "value": code,
                    "raw_text": t["text"],
                    "confidence": t.get("confidence"),
                    "bbox": t.get("bounding_box"),
                    "extraction_method": "currency_symbol_or_code",
                    "validation_status": "extracted",
                }
    return {
        "value": None,
        "raw_text": None,
        "confidence": None,
        "bbox": None,
        "extraction_method": "none",
        "validation_status": "not_present",
    }


def detect_financial_fields_dynamic(tokens: list[dict]) -> dict[str, dict]:
    """Dynamically locate financial labels (inline, right-aligned, or stacked below) and preserve evidence."""
    results: dict[str, dict] = {}
    for field_name, pat in FINANCIAL_LABELS.items():
        matching_labels = [t for t in tokens if re.search(pat, t["text"].strip(), re.IGNORECASE)]

        if field_name == "tax" and matching_labels:
            matching_labels = [
                lbl for lbl in matching_labels
                if not re.search(r"\btax\s+invoice\b", lbl["text"], re.IGNORECASE)
            ]
        if field_name == "tax" and matching_labels:
            # Sum multiple tax lines (e.g., CGST + SGST) if present, ignoring percentage-only tokens
            tax_sum = 0.0
            tax_found = False
            last_tok = None
            tax_evidence: list[dict] = []
            for lbl in matching_labels:
                inline_val = extract_inline_after_label(lbl["text"], pat)
                v = parse_number(inline_val) if inline_val else None
                src_tok = lbl if v is not None else None
                if v is None:
                    # Look across all tokens on the same visual line to the right (skipping % tokens)
                    y_tol = max(6.0, lbl["height"] * 0.9)
                    row_right = sorted(
                        [t for t in tokens if t is not lbl and t["cx"] > lbl["x2"] - 2.0 and abs(t["cy"] - lbl["cy"]) <= y_tol],
                        key=lambda t: t["cx"],
                    )
                    for rt in row_right:
                        if "%" in rt["text"]:
                            continue
                        cand = parse_number(rt["text"])
                        if cand is not None:
                            v = cand
                            src_tok = rt
                            break
                    # Fallback: tax amount wrapped onto the line directly below (e.g., CGST: 2.5% -> next line 8.25)
                    if v is None:
                        y_below_max = max(14.0, lbl["height"] * 2.2)
                        below_cands = [
                            t for t in tokens
                            if t is not lbl
                            and 0 < (t["cy"] - lbl["cy"]) <= y_below_max
                            and t["cx"] >= lbl["x1"]
                            and "%" not in t["text"]
                        ]
                        below_cands.sort(key=lambda t: (t["cy"] - lbl["cy"], abs(t["cx"] - lbl["cx"])))
                        for bt in below_cands:
                            if _is_any_known_label(bt["text"]) or re.match(r"^[A-Za-z][A-Za-z\s./-]{1,30}:", bt["text"].strip()):
                                continue
                            cand = parse_number(bt["text"])
                            if cand is not None:
                                v = cand
                                src_tok = bt
                                break
                if v is not None and src_tok is not None:
                    tax_sum += v
                    tax_found = True
                    last_tok = src_tok
                    tax_evidence.append({
                        "value": v,
                        "raw_text": src_tok["text"],
                        "confidence": src_tok.get("confidence"),
                        "bbox": src_tok.get("bounding_box"),
                    })

            if tax_found:
                results[field_name] = {
                    "value": round(tax_sum, 2),
                    "raw_text": last_tok["text"] if last_tok else None,
                    "confidence": last_tok.get("confidence") if last_tok else None,
                    "bbox": last_tok.get("bounding_box") if last_tok else None,
                    "evidence_tokens": tax_evidence,
                    "extraction_method": "inline_or_row_tax_sum",
                    "validation_status": "extracted",
                }
                continue

        best_choice = None
        for label_tok in reversed(matching_labels):
            inline_part = extract_inline_after_label(label_tok["text"], pat)
            inline_val = parse_number(inline_part) if inline_part else None
            if inline_val is not None:
                best_choice = (label_tok, inline_val, "inline_label_value")
                break
            val_tok = find_right_neighbor(label_tok, tokens, skip_currency_only=True)
            val = parse_number(val_tok["text"]) if val_tok else None
            if val is not None:
                best_choice = (val_tok, val, "geometry_right_neighbor")
                break
            below_tok = find_below_neighbor(label_tok, tokens)
            below_val = parse_number(below_tok["text"]) if (below_tok and not _is_any_known_label(below_tok["text"])) else None
            if below_val is not None:
                best_choice = (below_tok, below_val, "geometry_below_neighbor")
                break

        if not matching_labels:
            results[field_name] = {
                "value": None, "raw_text": None, "confidence": None, "bbox": None,
                "extraction_method": "none", "validation_status": "not_present",
            }
        elif best_choice is None:
            results[field_name] = {
                "value": None, "raw_text": None, "confidence": None, "bbox": None,
                "extraction_method": "none", "validation_status": "missing_value",
            }
        else:
            src_tok, val, method = best_choice
            results[field_name] = {
                "value": val,
                "raw_text": src_tok["text"],
                "confidence": src_tok.get("confidence"),
                "bbox": src_tok.get("bounding_box"),
                "extraction_method": method,
                "validation_status": "extracted",
            }
    results["currency"] = detect_currency_dynamic(tokens)
    return results


def detect_general_fields_dynamic(tokens: list[dict], layout_blocks: list[dict]) -> dict[str, dict]:
    results: dict[str, dict] = {}

    header_toks = [
        t for t in tokens
        if any(b["label"] == "header" and b["bbox"][0] <= t["cx"] <= b["bbox"][2] and b["bbox"][1] <= t["cy"] <= b["bbox"][3] for b in layout_blocks)
    ]
    header_toks.sort(key=lambda t: t["cy"])
    if header_toks:
        non_title_header = [t for t in header_toks if not GENERIC_TITLE_RE.match(t["text"].strip())]
        biz_tok = non_title_header[0] if non_title_header else header_toks[0]
        biz_method = "layout_header_top_line"
    else:
        non_empty = sorted([t for t in tokens if len(t["text"].strip()) >= 3], key=lambda t: t["cy"])
        non_title = [t for t in non_empty if not GENERIC_TITLE_RE.match(t["text"].strip())]
        biz_tok = non_title[0] if non_title else (non_empty[0] if non_empty else None)
        biz_method = "top_page_line_fallback"

    results["business_name"] = {
        "value": biz_tok["text"] if biz_tok else None,
        "raw_text": biz_tok["text"] if biz_tok else None,
        "confidence": biz_tok.get("confidence") if biz_tok else None,
        "bbox": biz_tok.get("bounding_box") if biz_tok else None,
        "extraction_method": biz_method if biz_tok else "none",
        "validation_status": "extracted" if biz_tok else "missing",
    }

    for fname in ("bill_number", "bill_date"):
        lbl = next((t for t in tokens if re.search(GENERAL_LABELS[fname], t["text"].strip(), re.IGNORECASE)), None)
        if not lbl:
            results[fname] = {"value": None, "raw_text": None, "confidence": None, "bbox": None, "extraction_method": "none", "validation_status": "not_present"}
            continue
        inline_val = extract_inline_after_label(lbl["text"], GENERAL_LABELS[fname])
        if inline_val:
            results[fname] = {
                "value": inline_val,
                "raw_text": lbl["text"],
                "confidence": lbl.get("confidence"),
                "bbox": lbl.get("bounding_box"),
                "extraction_method": "inline_label_value",
                "validation_status": "extracted",
            }
        else:
            val_tok = find_right_neighbor(lbl, tokens)
            method = "geometry_right_neighbor"
            if val_tok is None or _is_any_known_label(val_tok["text"]):
                below_tok = find_below_neighbor(lbl, tokens)
                if below_tok is not None and not _is_any_known_label(below_tok["text"]):
                    val_tok = below_tok
                    method = "geometry_below_neighbor"
                elif val_tok is not None and _is_any_known_label(val_tok["text"]):
                    val_tok = None
            results[fname] = {
                "value": val_tok["text"] if val_tok else None,
                "raw_text": val_tok["text"] if val_tok else None,
                "confidence": val_tok.get("confidence") if val_tok else None,
                "bbox": val_tok.get("bounding_box") if val_tok else None,
                "extraction_method": method if val_tok else "none",
                "validation_status": "extracted" if val_tok else "missing_value",
            }

    cust_lbl = next((t for t in tokens if re.search(GENERAL_LABELS["customer_anchor"], t["text"].strip(), re.IGNORECASE)), None)
    if not cust_lbl:
        results["customer_name"] = {"value": None, "raw_text": None, "confidence": None, "bbox": None, "extraction_method": "none", "validation_status": "not_present"}
    else:
        inline_cust = extract_inline_after_label(cust_lbl["text"], GENERAL_LABELS["customer_anchor"])
        if inline_cust:
            results["customer_name"] = {
                "value": inline_cust,
                "raw_text": cust_lbl["text"],
                "confidence": cust_lbl.get("confidence"),
                "bbox": cust_lbl.get("bounding_box"),
                "extraction_method": "inline_label_value",
                "validation_status": "extracted",
            }
        else:
            right_cust = find_right_neighbor(cust_lbl, tokens)
            if right_cust is not None and not _is_any_known_label(right_cust["text"]):
                cust_val = right_cust
                cust_method = "geometry_right_neighbor"
            else:
                below_cust = find_below_neighbor(cust_lbl, tokens)
                if below_cust is not None and not _is_any_known_label(below_cust["text"]):
                    cust_val = below_cust
                    cust_method = "geometry_below_neighbor"
                else:
                    cust_val = None
                    cust_method = "none"
            results["customer_name"] = {
                "value": cust_val["text"] if cust_val else None,
                "raw_text": cust_val["text"] if cust_val else None,
                "confidence": cust_val.get("confidence") if cust_val else None,
                "bbox": cust_val.get("bounding_box") if cust_val else None,
                "extraction_method": cust_method,
                "validation_status": "extracted" if cust_val else "missing_value",
            }

    return results


def recover_missing_cell_with_crop(
    image_path: Path,
    crop_box: list[int],
    ocr_engine,
    use_adaptive_thresh: bool = True,
) -> dict | None:
    """Crop a dynamically computed missing-cell box and run PP-OCRv6 Small."""
    img = Image.open(image_path).convert("RGB").crop(tuple(crop_box))
    if use_adaptive_thresh:
        gray_3x = np.array(img.convert("L").resize((img.width * 3, img.height * 3), Image.Resampling.BICUBIC))
        thresh = cv2.adaptiveThreshold(gray_3x, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 15, 6)
        proc_img = np.array(Image.fromarray(thresh).convert("RGB"))
    else:
        proc_img = np.array(img)

    res_list = ocr_engine.predict(proc_img)
    for res in res_list:
        d = res.json if hasattr(res, "json") else {}
        payload = d.get("res", d) if isinstance(d, dict) else {}
        texts = payload.get("rec_texts", [])
        scores = payload.get("rec_scores", [])
        if texts:
            return {
                "text": " ".join(texts).strip(),
                "confidence": round(float(scores[0]), 4) if scores else None,
                "crop_box": crop_box,
                "source": "dynamic_missing_cell_crop",
            }
    return None

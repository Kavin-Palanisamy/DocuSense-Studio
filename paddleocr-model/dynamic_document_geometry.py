"""Dynamic, resolution-independent document geometry module."""
import re
from statistics import median

_PUNCT_ONLY_RE = re.compile(r"^[\s:#\-–—|/.,]+$")


def get_bbox_bounds(poly: list) -> tuple[float, float, float, float]:
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    return float(min(xs)), float(min(ys)), float(max(xs)), float(max(ys))


def normalize_tokens(lines: list[dict], page_width: int, page_height: int) -> list[dict]:
    """Attach pixel bounds, centers, heights, and [0..1] normalized coordinates."""
    w = max(1, page_width)
    h = max(1, page_height)
    enriched = []
    for item in lines:
        poly = item.get("bounding_box", [])
        if not poly:
            continue
        x1, y1, x2, y2 = get_bbox_bounds(poly)
        cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
        line_h = max(1.0, y2 - y1)
        enriched.append({
            **item,
            "x1": x1,
            "y1": y1,
            "x2": x2,
            "y2": y2,
            "cx": cx,
            "cy": cy,
            "height": line_h,
            "norm_bbox": [x1 / w, y1 / h, x2 / w, y2 / h],
            "norm_cx": cx / w,
            "norm_cy": cy / h,
        })
    return enriched


def estimate_median_line_height(tokens: list[dict]) -> float:
    heights = [t["height"] for t in tokens if t.get("height", 0) > 0]
    return float(median(heights)) if heights else 12.0


def cluster_rows_dynamic(tokens: list[dict], height_factor: float = 0.75) -> list[list[dict]]:
    """Group tokens into rows using median line height instead of fixed pixel thresholds."""
    if not tokens:
        return []
    med_h = estimate_median_line_height(tokens)
    y_tol = max(4.0, med_h * height_factor)

    sorted_toks = sorted(tokens, key=lambda t: t["cy"])
    rows: list[list[dict]] = []
    for tok in sorted_toks:
        if not rows:
            rows.append([tok])
            continue
        row_cy = sum(x["cy"] for x in rows[-1]) / len(rows[-1])
        if abs(tok["cy"] - row_cy) <= y_tol:
            rows[-1].append(tok)
        else:
            rows.append([tok])

    for r in rows:
        r.sort(key=lambda t: t["cx"])
    return rows


def find_right_neighbor(
    label_tok: dict,
    tokens: list[dict],
    y_tol_factor: float = 0.65,
    skip_currency_only: bool = False,
) -> dict | None:
    """Find closest non-punctuation token to the right on the same visual line (scaled by label height)."""
    y_tol = max(5.0, label_tok["height"] * y_tol_factor)
    candidates = []
    for t in tokens:
        if t is label_tok or t["cx"] <= label_tok["x2"] - 2.0 or abs(t["cy"] - label_tok["cy"]) > y_tol:
            continue
        txt = t["text"].strip()
        if not txt or _PUNCT_ONLY_RE.match(txt):
            continue
        if skip_currency_only and re.fullmatch(r"(?:₹|rs\.?|inr|\$|€|£)", txt, re.IGNORECASE):
            continue
        candidates.append(t)
    if not candidates:
        return None
    candidates.sort(key=lambda t: (abs(t["cy"] - label_tok["cy"]), t["cx"] - label_tok["cx"]))
    return candidates[0]


def find_below_neighbor(
    label_tok: dict,
    tokens: list[dict],
    max_dy_factor: float = 2.5,
    x_align_tol_factor: float = 4.0,
) -> dict | None:
    """Find closest non-punctuation token directly below a label (scaled by label height)."""
    max_dy = max(12.0, label_tok["height"] * max_dy_factor)
    x_tol = max(20.0, label_tok["height"] * x_align_tol_factor)
    candidates = []
    for t in tokens:
        if t is label_tok:
            continue
        dy = t["cy"] - label_tok["cy"]
        if not (0 < dy <= max_dy) or abs(t["x1"] - label_tok["x1"]) > x_tol:
            continue
        txt = t["text"].strip()
        if not txt or _PUNCT_ONLY_RE.match(txt):
            continue
        candidates.append(t)
    if not candidates:
        return None
    candidates.sort(key=lambda t: t["cy"] - label_tok["cy"])
    return candidates[0]

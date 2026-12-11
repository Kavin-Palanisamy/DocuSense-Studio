"""Generate individual and 2x2 comparison visualizations from saved prediction JSONs."""
import json
from pathlib import Path
from PIL import Image, ImageDraw


def render_model_overlay(image_path: Path, pred_json_path: Path, out_path: Path, title: str) -> Image.Image:
    img = Image.open(image_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    data = json.loads(pred_json_path.read_text(encoding="utf-8"))

    for item in data.get("lines", []):
        poly = item.get("bounding_box", [])
        if poly and len(poly) >= 4:
            pts = [tuple(p) for p in poly]
            draw.polygon(pts, outline=(0, 120, 215), width=2)
            conf = item.get("confidence")
            conf_str = f"{conf:.2f}" if conf is not None else "n/a"
            draw.text((pts[0][0], max(0, pts[0][1] - 12)), f"{item['text']} ({conf_str})", fill=(200, 0, 0))

    draw.rectangle([(0, 0), (img.width, 28)], fill=(20, 20, 20))
    draw.text((10, 8), f"{title} | lines={len(data.get('lines', []))}", fill=(255, 255, 255))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path)
    return img


if __name__ == "__main__":
    orig_path = Path("data/real_bills/medical/bills.jpeg")
    orig = Image.open(orig_path).convert("RGB")
    draw_orig = ImageDraw.Draw(orig)
    draw_orig.rectangle([(0, 0), (orig.width, 28)], fill=(20, 20, 20))
    draw_orig.text((10, 8), "Original: bills.jpeg", fill=(255, 255, 255))

    small_img = render_model_overlay(
        orig_path,
        Path("outputs/predictions/bills_PP-OCRv6_small.json"),
        Path("visualizations/bills_PP-OCRv6_small.png"),
        "PP-OCRv6 Small",
    )
    med_img = render_model_overlay(
        orig_path,
        Path("outputs/predictions/bills_PP-OCRv6_medium.json"),
        Path("visualizations/bills_PP-OCRv6_medium.png"),
        "PP-OCRv6 Medium",
    )
    tamil_img = render_model_overlay(
        orig_path,
        Path("outputs/predictions/bills_PP-OCRv5_tamil.json"),
        Path("visualizations/bills_PP-OCRv5_tamil.png"),
        "PP-OCRv5 Tamil (N/A for EN)",
    )

    w, h = orig.size
    grid = Image.new("RGB", (w * 2, h * 2), color=(240, 240, 240))
    grid.paste(orig, (0, 0))
    grid.paste(small_img, (w, 0))
    grid.paste(med_img, (0, h))
    grid.paste(tamil_img, (w, h))
    grid.save(Path("visualizations/bills_comparison_grid.png"))
    print("Saved comparison visualizations to visualizations/")

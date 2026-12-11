"""Generate a realistic sample hospital bill image for initial CPU OCR testing."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


def create_sample_bill(output_path: Path) -> None:
    img = Image.new("RGB", (800, 620), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)

    try:
        font_lg = ImageFont.truetype("arial.ttf", 28)
        font_md = ImageFont.truetype("arial.ttf", 20)
        font_sm = ImageFont.truetype("arial.ttf", 18)
    except OSError:
        font_lg = ImageFont.load_default()
        font_md = ImageFont.load_default()
        font_sm = ImageFont.load_default()

    lines = [
        (40, 30, "ABC HOSPITAL", font_lg),
        (40, 70, "123 HealthCare Avenue, Chennai", font_sm),
        (40, 105, "--------------------------------------------------", font_sm),
        (40, 140, "Bill No: INV-2026-0042      Date: 06-12-2026", font_md),
        (40, 175, "Patient Name: Kavin", font_md),
        (40, 215, "--------------------------------------------------", font_sm),
        (40, 250, "Description                    Amount (INR)", font_md),
        (40, 290, "Consultation Fee                  500.00", font_sm),
        (40, 325, "Medicine                          1200.00", font_sm),
        (40, 360, "Laboratory Tests                  800.00", font_sm),
        (40, 405, "--------------------------------------------------", font_sm),
        (40, 440, "Subtotal:                         2500.00", font_md),
        (40, 475, "Tax (0%):                            0.00", font_md),
        (40, 515, "TOTAL AMOUNT:                     2500.00", font_lg),
    ]

    for x, y, text, font in lines:
        draw.text((x, y), text, fill=(0, 0, 0), font=font)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path)
    print(f"Saved sample bill to {output_path}")


if __name__ == "__main__":
    create_sample_bill(Path("data/samples/hospital_bill_sample.png"))

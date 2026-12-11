"""Compare 200 DPI vs 150 DPI PDF rendering for speed and extraction parity."""
import json
import shutil
import tempfile
import time
from pathlib import Path
import pymupdf
import run_document_intelligence_optimized as opt

tmp = Path(tempfile.mkdtemp())
try:
    p = tmp / "scan.pdf"
    doc = pymupdf.open()
    pg = doc.new_page(width=740, height=740)
    pg.insert_image(pg.rect, filename="data/real_bills/medical/bills.jpeg")
    doc.save(str(p))
    doc.close()

    # Patch validate_and_render_pdf default dpi by wrapping
    orig_fn = opt.validate_and_render_pdf
    for dpi in (200, 150):
        opt.validate_and_render_pdf = lambda path, td, max_pages=10, _d=dpi: orig_fn(path, td, max_pages=max_pages, dpi=_d)
        t0 = time.perf_counter()
        out = opt.run_optimized_pipeline(p, tmp / f"out_{dpi}")
        dt = time.perf_counter() - t0
        b = json.loads((out / "extracted_bill.json").read_text(encoding="utf-8"))
        qtys = [i["quantity"] for i in b["items"]]
        print(f"DPI={dpi}: total={dt:.3f}s | bill#={b['general']['bill_number']} | qtys={qtys} | items={len(b['items'])} | total={b['financial']['grand_total']}")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

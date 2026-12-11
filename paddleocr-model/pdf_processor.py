"""PDF validation and page-by-page image rendering using PyMuPDF (fitz)."""
from pathlib import Path
import fitz

DEFAULT_MAX_PDF_PAGES = 10
DEFAULT_RENDER_DPI = 200


def validate_and_render_pdf(
    pdf_path: Path,
    temp_dir: Path,
    max_pages: int = DEFAULT_MAX_PDF_PAGES,
    dpi: int = DEFAULT_RENDER_DPI,
) -> tuple[int, list[Path]]:
    """Validate a PDF (non-corrupt, non-encrypted, <= max_pages) and render pages to PNGs."""
    try:
        doc = fitz.open(str(pdf_path))
    except Exception as exc:
        raise ValueError(f"Corrupted or unreadable PDF file: {exc}") from exc

    try:
        if doc.needs_pass:
            raise ValueError("Password-protected PDFs are not supported.")

        page_count = doc.page_count
        if page_count <= 0:
            raise ValueError("PDF contains 0 pages.")
        if page_count > max_pages:
            raise ValueError(f"PDF has {page_count} pages, exceeding the configured limit of {max_pages} pages.")

        temp_dir.mkdir(parents=True, exist_ok=True)
        zoom = dpi / 72.0
        matrix = fitz.Matrix(zoom, zoom)
        rendered_paths: list[Path] = []

        for page_idx in range(page_count):
            page = doc.load_page(page_idx)
            pix = page.get_pixmap(matrix=matrix, alpha=False)
            out_img = temp_dir / f"page_{page_idx + 1:03d}.png"
            pix.save(str(out_img))
            rendered_paths.append(out_img)

        return page_count, rendered_paths
    finally:
        doc.close()

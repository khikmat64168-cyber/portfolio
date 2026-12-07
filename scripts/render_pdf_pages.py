"""Render output/portfolio.pdf to PNG pages + contact sheets for visual QA.

Usage: python3 scripts/render_pdf_pages.py [pdf] [out_dir]
Requires PyMuPDF (pip install pymupdf) and Pillow.
"""
import sys
from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
pdf = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "output/portfolio.pdf"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "output/preview"
out.mkdir(parents=True, exist_ok=True)
for old in out.glob("*.png"):
    old.unlink()

doc = pymupdf.open(pdf)
pages = []
sizes = set()
for i, page in enumerate(doc, 1):
    sizes.add((round(page.rect.width), round(page.rect.height)))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5))
    f = out / f"page-{i:02d}.png"
    pix.save(f)
    pages.append(f)

# contact sheets, 6 pages each
for s in range(0, len(pages), 6):
    sheet = Image.new("RGB", (2 * 820, 3 * 480), "white")
    d = ImageDraw.Draw(sheet)
    for k, f in enumerate(pages[s:s + 6]):
        im = Image.open(f).resize((800, 450))
        x, y = (k % 2) * 820, (k // 2) * 480
        sheet.paste(im, (x + 10, y + 22))
        d.text((x + 10, y + 4), f.stem, fill="red")
    sheet.save(out / f"sheet-{s // 6 + 1}.png")

print(f"ok    {len(pages)} pages rendered → {out.relative_to(ROOT)} · page sizes (pt): {sorted(sizes)}")

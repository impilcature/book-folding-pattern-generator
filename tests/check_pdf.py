"""Validate the Letter PDF against the browser CSV and render every sheet."""
import csv
import sys
import numpy as np
from pathlib import Path
import pymupdf as pdf

out = Path(".artifacts")
mm = 72 / 25.4
name = sys.argv[1] if len(sys.argv) > 1 else "sample"
compact = name != "sample"
top, length = (46, 230) if compact else (90, 220)
with (out / f"{name}.csv").open(encoding="utf-8-sig", newline="") as f:
    rows = list(csv.reader(f))[1:]
doc = pdf.open(out / f"{name}.pdf")
assert len(doc) == (len(rows)+19)//20
if compact:
    assert 0 < len(rows) <= 388
    first = 25 + 2*((388-len(rows))//2)
else:
    assert len(rows) == 180
    first = 21
assert doc.xref_get_key(doc.pdf_catalog(), "ViewerPreferences/PrintScaling")[1] == "/None"


def close(a, b):
    return abs(a - b) < 0.002


for i, page in enumerate(doc):
    assert tuple(page.mediabox) == (0, 0, 612, 792)
    drawings = page.get_drawings()
    lines = [(item[1], item[2], path["width"]) for path in drawings
             for item in path["items"] if item[0] == "l"]
    boxes = [item[1] for path in drawings for item in path["items"] if item[0] == "re"]
    guides = [a.x for a, b, w in lines if close(a.x, b.x)
              and close(a.y, top + length * mm) and close(b.y, top)]
    assert len(guides) == len(boxes) == min(20, len(rows)-20*i)
    for dx, dy in [(50, 0), (0, 50)]:
        assert any(close(abs(b.x-a.x), dx*mm) and close(abs(b.y-a.y), dy*mm)
                   for a, b, w in lines)
    words = page.get_text("words")
    for j, x in enumerate(guides):
        idx = i * 20 + j
        row = rows[idx]
        assert int(row[3]) == first + idx*2
        assert close(x, 85 + (j + .5)*8*mm)
        assert any(close(box.x0, x-3) and close(box.width, 6) for box in boxes)
        labels = [w[4] for w in words if abs((w[0]+w[2])/2-x) < 3]
        assert row[3] in labels
        marks = [(a.y, b.y) for a, b, w in lines if close(a.x, x) and close(w, 1.8)]
        if not row[4]:
            assert not marks and "SKIP" in labels
            continue
        assert len(marks) == 1
        for y, cm in zip(marks[0], row[4:6]):
            assert close(y, top + float(cm)*10*mm)
            assert any(close(a.x, x-3) and close(b.x, x+3) and close(a.y, y)
                       and close(b.y, y) for a, b, w in lines)
    # Allow one raster pixel of rounding at the 5 mm edge.
    pix = page.get_pixmap(dpi=150, colorspace=pdf.csGRAY)
    y, x = np.nonzero(np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width) < 255)
    assert min(x.min(), y.min(), pix.width-x.max()-1, pix.height-y.max()-1) >= 29
    pix.save(out / f"{name}-sheet-{i+1}.png")
    page.get_pixmap(matrix=pdf.Matrix(.52, .52)).save(out / f"{name}-thumb-{i+1}.png")
print(name, len(doc), "sheets", len(rows), "guides", first, rows[-1][3])

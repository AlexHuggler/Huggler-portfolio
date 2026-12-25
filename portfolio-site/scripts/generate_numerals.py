#!/usr/bin/env python3
"""Outlines of the characters the 3D stage can build out of bars.

Reads the site's own typeface (Archivo, SIL Open Font License) and writes
src/scripts/stage/glyphs.json: one path per character, straight lines (L) and
quadratic curves (Q), y up, in font units. scripts/stage/numerals.ts slices
them into bars.

    pip install fonttools brotli
    python3 scripts/generate_numerals.py
"""
import json
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SITE = Path(__file__).resolve().parent.parent
FONT = SITE / "node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2"
OUT = SITE / "src/scripts/stage/glyphs.json"
CHARS = "0123456789$KM,.+%? AEGHLRUX"  # figures, and the letters of the name in the footer
CUT = {"wdth": 92, "wght": 800}  # a little narrower and heavier than the headings
# In 3D the figures stand on a floor, so nothing may hang below the baseline:
# the dollar sign is fitted to the height of the digits, the comma is lifted.
FIT, LIFT = "$", ","


class Pen(BasePen):
    def __init__(self, glyphs, scale=(1, 1), up=0):
        super().__init__(glyphs)
        self.out, self.scale, self.up = [], scale, up

    def add(self, op, *points):
        (sx, sy), up = self.scale, self.up
        self.out.append(op + " ".join(f"{round(x * sx)} {round((y + up) * sy)}" for x, y in points))

    def _moveTo(self, p):
        self.add("M", p)

    def _lineTo(self, p):
        self.add("L", p)

    def _qCurveToOne(self, c, p):
        self.add("Q", c, p)

    def _closePath(self):
        self.out.append("Z")


font = instantiateVariableFont(TTFont(FONT), CUT)
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
cap = font["OS/2"].sCapHeight
data = {"cap": cap, "glyphs": {}}
for ch in CHARS:
    name = cmap[ord(ch)]
    box = BoundsPen(glyphs)
    glyphs[name].draw(box)
    _, low, _, high = box.bounds or (0, 0, 0, cap)  # a space has none
    scale, up = (1, 1), 0
    if ch in FIT:
        scale, up = (0.94, cap / (high - low)), -low
    elif ch in LIFT:
        up = -low
    pen = Pen(glyphs, scale, up)
    glyphs[name].draw(pen)
    data["glyphs"][ch] = {"w": round(glyphs[name].width * scale[0]), "d": "".join(pen.out)}
OUT.write_text(json.dumps(data, indent=1) + "\n")
print(f"wrote {OUT.relative_to(SITE)} ({OUT.stat().st_size / 1024:.1f} KB, {len(data['glyphs'])} characters)")

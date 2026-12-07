"""Puts the scans and the pictures from fits side by side.

Usage: uv run --with pillow python show-fits.py <out.png> <round>...
"""

import pathlib
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).parent
PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"]
WIDTH, HEIGHT, HEADER = 560, 320, 36

out, *rounds = sys.argv[1:]
names = ["Real scan", *rounds]
sheet = Image.new("RGB", (WIDTH * len(names), (HEIGHT + HEADER) * len(PAPERS)), "white")
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(20)

for row, paper in enumerate(PAPERS):
    paths = [HERE / "targets" / f"{paper}.png", *(HERE / "rounds" / name / f"{paper}.jpg" for name in rounds)]

    for column, (name, path) in enumerate(zip(names, paths)):
        corner = (column * WIDTH, row * (HEIGHT + HEADER))
        draw.text((corner[0] + 10, corner[1] + 6), f"{name}, {paper.removeprefix('scan-')}", "black", font)
        sheet.paste(Image.open(path).convert("RGB"), (corner[0], corner[1] + HEADER))

sheet.save(out)

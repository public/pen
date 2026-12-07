"""Compares the edges of rendered ink with the range found over many real inks. See ink_edges.py and measure-library.py.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-edges.py [--check] <paper> <round>...
"""

import json
import pathlib
import sys

import numpy as np
from ink_edges import measure_edges
from PIL import Image, ImageFilter

HERE = pathlib.Path(__file__).parent
# Microns per pixel, and the paper's name in the library.
PAPERS = {"scan-cream": (58, "rhodia"), "scan-smooth-white": (58, "tomoe-river"), "scan-copy-paper": (55, "copy")}
COLUMNS = ["fine", "medium", "coarse", "spikes"]


def show(name, values):
    print(f"{name:40}", *(f"{values[column] * (100 if column == 'spikes' else 1):7.1f}" for column in COLUMNS))


paper, *rounds = [argument for argument in sys.argv[1:] if argument != "--check"]
microns, real_paper = PAPERS[paper]
library = [row for row in json.loads((HERE / "library-edges.json").read_text()) if row["paper"] == real_paper]

print(f"{paper:40}", *(f"{column:>7}" for column in COLUMNS))

for share in (0.1, 0.5, 0.9):
    show(f"{len(library)} real inks, {share:.0%} are below", {column: np.quantile([row[column] for row in library], share) for column in COLUMNS})

for name in rounds:
    picture = Image.open(HERE / "rounds" / name / f"{paper}.jpg").convert("RGB")
    show(name, measure_edges(picture, microns))

    if "--check" in sys.argv:
        show(f"{name}, sharpened", measure_edges(picture.filter(ImageFilter.UnsharpMask(1, 100, 0)), microns))

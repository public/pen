"""Measures ink edges over many inks in the Mountain of Ink scans, and saves the numbers, never the pictures, in library-edges.json.

Each ink is written with five nibs on four papers. The paper is told from the sheet's shape and colour.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-library.py [number of inks]
"""

import json
import multiprocessing
import pathlib
import random
import sys

import numpy as np
from ink_edges import NAMES, measure_edges, read_strength
from PIL import Image
from scipy import ndimage

HERE = pathlib.Path(__file__).parent
LIBRARY = pathlib.Path.home() / "Documents/code/pen-playground/references/samples/mountain-of-ink/images"
SHEET_WIDTH = 2500
# In pixels.
SMALLEST_LETTER = 250
SWAB_MARGIN = 60
SHORTEST_WRITING = 700
# The five nibs' writing, without the heading above, the names of the nibs, and the swab below.
WRITING = (0.42, 0.13, 0.97, 0.68)


def crop_writing(sheet):
    left, top, right, bottom = WRITING
    writing = sheet.convert("RGB").crop([round(side) for side in (sheet.width * left, sheet.height * top, sheet.width * right, sheet.height * bottom)])
    strength, _, _ = read_strength(writing)
    swabbed = np.flatnonzero((strength > 0.3).mean(1) > 0.4)

    # The swab sits higher on some sheets.
    return writing.crop((0, 0, writing.width, max(1, swabbed[0] - SWAB_MARGIN))) if len(swabbed) else writing


def name_paper(size, colour):
    red, _, blue = colour

    if size[1] / size[0] > 1.5:
        return "copy"

    if red - blue < 4:
        return "tomoe-river"

    return "rhodia" if red - blue > 19 else "leuchtturm"


def measure_ink(folder):
    rows = []

    for path in sorted(folder.glob("*.jpg")):
        with Image.open(path) as sheet:
            if sheet.width != SHEET_WIDTH or not 1.39 < sheet.height / sheet.width < 1.6:
                continue

            writing = crop_writing(sheet)
            size = sheet.size

        if writing.height < SHORTEST_WRITING:
            continue

        strength, contrast, colour = read_strength(writing)
        inked = float(np.mean(strength > 0.5))

        # The backs of sheets show little ink, and full pages of text are another kind of sheet.
        if contrast < 130 or not 0.004 < inked < 0.12:
            continue

        labels, _ = ndimage.label(strength > 0.5)
        areas = np.bincount(labels.ravel())[1:]

        # Otherwise most of the ink is printed dots.
        if areas[areas > SMALLEST_LETTER].sum() < 0.85 * areas.sum():
            continue

        paper = name_paper(size, colour)
        edges = measure_edges(writing, 55 if paper == "copy" else 58)

        if edges:
            rows.append({"ink": folder.name, "file": path.name, "paper": paper, "colour": [round(float(value)) for value in colour], "inked": round(inked, 4), **{key: round(value, 4) for key, value in edges.items()}})

    papers = {row["paper"] for row in rows}

    # A normal review has one written sheet per paper. Others are comparisons and tests of notebooks, some with printed grids.
    return rows if len(papers) == len(rows) >= 3 else []


if __name__ == "__main__":
    folders = sorted(folder for folder in LIBRARY.iterdir() if folder.is_dir())
    chosen = random.Random(1).sample(folders, int(sys.argv[1]) if len(sys.argv) > 1 else 80)

    with multiprocessing.Pool(3) as pool:
        rows = [row for ink in pool.imap(measure_ink, chosen) for row in ink]

    (HERE / "library-edges.json").write_text(json.dumps(rows, indent=1))

    for paper in sorted({row["paper"] for row in rows}):
        own = [row for row in rows if row["paper"] == paper]
        print(paper, len(own), "sheets", {name: np.round(np.quantile([row[name] for row in own], [0.1, 0.5, 0.9]), 4).tolist() for name in [*NAMES, "spikes", "contrast"]})

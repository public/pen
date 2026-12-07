"""How light real teal inks are in pen writing, away from any sheen. Prints shares of the paper's light and saves nothing.

Teal here means red is absorbed most, and green and blue about equally. Which inks sheen comes from library-sheen.json.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-teal.py
"""

import importlib
import json
import multiprocessing
import pathlib

import numpy as np
from ink_edges import read_strength
from ink_sheen import EDGE_PIXELS, find_sheen, read_light
from PIL import Image

HERE = pathlib.Path(__file__).parent
shapes = importlib.import_module("measure-sheen-shapes")
library = shapes.library
SHEENING = 0.05
# Strongly sheening blue-teals, the closest to our look.
CLOSEST = ("vnt-bisperas", "wea-old-man-and-the-sea", "cv-bluish-green", "3o-marine-green", "pi-ku-jaku")


def is_teal(plain):
    return int(np.argmax(plain)) == 0 and abs(plain[1] - plain[2]) < 0.15 and plain[1] < 0.75


def find_rhodia_writing(pictures):
    for path in pictures.values():
        with Image.open(path) as sheet:
            if sheet.width != library.SHEET_WIDTH or not 1.39 < sheet.height / sheet.width < 1.6:
                continue

            writing = library.crop_writing(sheet)
            size = sheet.size

        if writing.height < library.SHORTEST_WRITING:
            continue

        strength, contrast, colour = read_strength(writing)

        if contrast > 60 and 0.004 < float(np.mean(strength > 0.5)) < 0.12 and library.name_paper(size, colour) == "rhodia":
            return writing

    return None


def measure_ink(task):
    """Dark, middle and pale ink: a tenth, half and nine tenths of the way up in each colour."""
    name, pictures, plain = task
    writing = find_rhodia_writing(pictures)

    if writing is None:
        return name, None

    light = read_light(writing)
    depth, _, _, sheen = find_sheen(light, np.array(plain))
    ink = (depth > EDGE_PIXELS) & ~sheen

    return name, np.percentile(light[ink], [10, 50, 90], axis=0) if ink.sum() > 3000 else None


def main():
    measured = json.loads((HERE / "library-sheen.json").read_text())
    inks = shapes.list_inks()
    tasks = []

    for name, found in measured.items():
        if found and found.get("plain") and "swab" in found and name in inks and found["swab"]["share"] > SHEENING and is_teal(found["plain"]):
            tasks.append((name, inks[name], found["plain"]))

    with multiprocessing.Pool(4) as pool:
        colours = {name: colour for name, colour in pool.imap_unordered(measure_ink, tasks) if colour is not None}

    for label, names in (("All sheening teals", list(colours)), ("Closest to our look", [name for name in CLOSEST if name in colours])):
        middle = np.median([colours[name] for name in names], axis=0)
        print(f"{label}, {len(names)} inks, red/green/blue %")

        for part, colour in zip(("dark", "middle", "pale"), middle):
            print(f"  {part}: {'/'.join(f'{100 * channel:.0f}' for channel in colour)}")


if __name__ == "__main__":
    main()

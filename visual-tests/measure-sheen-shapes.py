"""Measures where sheen forms, over many inks in the Mountain of Ink scans, and saves the numbers, never the pictures, in library-sheen.json.

Each ink has a wide swab, brush lettering, and writing with five nibs on four papers. Plain colour comes from the copy paper.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-sheen-shapes.py [number of inks]
"""

import collections
import importlib
import json
import multiprocessing
import pathlib
import random
import re
import sys

import numpy as np
from ink_edges import read_strength
from ink_sheen import can_judge, describe_sheen, is_flat_scan, read_light, read_plain_colour
from PIL import Image
from scipy import ndimage

HERE = pathlib.Path(__file__).parent
library = importlib.import_module("measure-library")
PAGE_MICRONS = 56
DOTS_APART_MM = 5


def list_inks():
    inks = collections.defaultdict(dict)

    for path in sorted(library.LIBRARY.glob("*/*.jpg")):
        named = re.match(r"(.+)-(\d+)-[0-9a-f]{10}$", path.stem)

        if named:
            inks[named[1]].setdefault(int(named[2]), path)

    return {name: pictures for name, pictures in inks.items() if {2, 3} <= set(pictures) and len(pictures) >= 8}


def measure_scale(picture):
    """Microns per pixel, from the printed dots. They are 5 mm apart."""
    grey = np.asarray(picture.convert("L")).astype(np.float32)
    darker = ndimage.median_filter(grey[::2, ::2], 15) - grey[::2, ::2]
    labels, count = ndimage.label(darker > 12)

    if count < 30:
        return None

    sizes = np.bincount(labels.ravel())[1:]
    middles = np.array(ndimage.center_of_mass(labels > 0, labels, np.arange(1, count + 1)))[(sizes > 3) & (sizes < 80)] * 2
    apart = []

    for middle in middles:
        offset = np.abs(middles - middle)
        level = offset[(offset[:, 0] < 4) & (offset[:, 1] > 50) & (offset[:, 1] < 140), 1]

        if len(level):
            apart.append(level.min())

    if len(apart) < 20:
        return None

    counts, edges = np.histogram(apart, bins=np.arange(50, 141, 2))
    best = edges[counts.argmax()] + 1
    near = np.abs(np.array(apart) - best) < 3

    return DOTS_APART_MM * 1000 / float(np.mean(np.array(apart)[near])) if near.mean() > 0.35 else None


def measure_ink(task):
    name, pictures = task
    pages = {}

    for number, path in pictures.items():
        with Image.open(path) as sheet:
            if sheet.width != library.SHEET_WIDTH or not 1.39 < sheet.height / sheet.width < 1.6:
                continue

            writing = library.crop_writing(sheet)
            size = sheet.size

        if writing.height < library.SHORTEST_WRITING:
            continue

        strength, contrast, colour = read_strength(writing)

        if contrast > 60 and 0.004 < float(np.mean(strength > 0.5)) < 0.12:
            pages.setdefault(library.name_paper(size, colour), writing)

    if "copy" not in pages:
        return name, None

    plain = read_plain_colour(read_light(pages["copy"]))

    if not can_judge(plain):
        return name, {"plain": None if plain is None else plain.tolist()}

    found = {"plain": plain.tolist()}

    for paper, writing in pages.items():
        found[paper] = describe_sheen(read_light(writing), plain, PAGE_MICRONS)

    for number, kind in ((2, "lettering"), (3, "swab")):
        with Image.open(pictures[number]) as opened:
            picture = opened.convert("RGB")

        if picture.width < 2400 or not 0.45 < picture.height / picture.width < 0.55:
            continue

        light = read_light(picture)

        if is_flat_scan(light):
            microns = measure_scale(picture)
            found[kind] = describe_sheen(light, plain, microns or 67) | {"microns": microns}

    return name, found


def main():
    inks = list_inks()
    chosen = random.Random(1).sample(sorted(inks), min(int(sys.argv[1]) if len(sys.argv) > 1 else 400, len(inks)))

    with multiprocessing.Pool(4) as pool:
        found = {}

        for done, (name, result) in enumerate(pool.imap_unordered(measure_ink, [(name, inks[name]) for name in chosen]), 1):
            found[name] = result

            if done % 50 == 0:
                print(done, flush=True)

    (HERE / "library-sheen.json").write_text(json.dumps({name: found[name] for name in sorted(found)}, separators=(",", ":")))
    print(f"{len(inks)} inks to choose from, {len(found)} read, {sum(bool(result and len(result) > 1) for result in found.values())} judged")


if __name__ == "__main__":
    main()

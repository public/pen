"""Bare gaps left in ink where strokes meet, and how far ink fills the corners of crossings. In real scans and in our renders.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-joins.py library
       uv run --with numpy,scipy,scikit-image,pillow python measure-joins.py <round>...

Gaps are patches of paper closed in by ink, for each 100 line widths of writing, by the widest circle that fits in them, in line widths.
Corners: how much further ink reaches between two arms than two straight lines of that width would, in line widths (25%, half and 75% lie below).
"""

import json
import multiprocessing
import os
import pathlib
import sys

import numpy as np
from ink_crossings import find_crossings
from ink_edges import read_strength
from PIL import Image
from scipy import ndimage
from skimage.morphology import skeletonize

HERE = pathlib.Path(__file__).parent
ROUNDS = pathlib.Path(os.environ.get("ROUNDS", HERE / "rounds"))
LIBRARY = pathlib.Path.home() / "Pictures/mountain-of-ink/images"
GAPS = [0, 0.15, 0.3, 0.5, 0.8]
# Scans are read at this many times their size, as gaps are only a pixel or two wide.
FINER = 3
# Ink strength in the middle of a gap, where 0 is paper and 1 is ink. Blur keeps the narrowest from reaching 0.
BARE = 0.25
# Enough sheets of each paper, and dark enough inks, to tell paper from ink.
SHEETS = 14
CONTRAST = 220


def measure_joins(picture):
    strength, _, _ = read_strength(picture)
    strength = ndimage.zoom(strength, FINER, order=1)
    ink = strength > 0.5
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ndimage.binary_opening(ndimage.binary_fill_holes(ink) & ink))

    if middle.sum() < 600:
        return None

    width = 2 * float(np.median(depth[middle]))
    patches, count = ndimage.label(~ink)
    outside = np.unique(np.concatenate([patches[0], patches[-1], patches[:, 0], patches[:, -1]]))
    room = ndimage.distance_transform_edt(~ink)
    widest = 2 * ndimage.maximum(room, patches, range(1, count + 1)) / width if count else np.array([])
    palest = ndimage.minimum(strength, patches, range(1, count + 1))
    places = ndimage.center_of_mass(~ink, patches, range(1, count + 1))
    # Pale ink is not a gap.
    closed = [(float(size), row / FINER, column / FINER) for number, (size, pale, (row, column)) in enumerate(zip(widest, palest, places), 1) if number not in outside and pale < BARE]
    corners = []

    for row, column, near, far, angle in find_crossings(ink, width):
        for index in range(4):
            first, second = near[index], near[(index + 1) % 4]
            between = (second - first) % (2 * np.pi)
            towards = first + between / 2
            distances = np.arange(0, 1.6 * width, 0.5)
            along = ndimage.map_coordinates(strength, [row + distances * np.sin(towards), column + distances * np.cos(towards)], order=1)
            bare = np.flatnonzero(along < 0.5)

            if len(bare) == 0:
                continue

            corners.append((float(np.degrees(between)), float(distances[bare[0]] / width - 0.5 / np.sin(between / 2))))

    return {"length": float(middle.sum() / width), "width": width / FINER, "closed": closed, "corners": corners}


def choose_sheets():
    chosen = {}

    for row in json.loads((HERE / "library-edges.json").read_text()):
        if row["contrast"] > CONTRAST and len(chosen.setdefault(row["paper"], [])) < SHEETS:
            chosen[row["paper"]].append(row)

    return [row for rows in chosen.values() for row in rows]


def measure_sheet(row):
    from importlib.util import module_from_spec, spec_from_file_location

    specification = spec_from_file_location("measure_library", HERE / "measure-library.py")
    library = module_from_spec(specification)
    specification.loader.exec_module(library)

    with Image.open(LIBRARY / row["ink"] / row["file"]) as sheet:
        return row["paper"], measure_joins(library.crop_writing(sheet))


def show(name, sheets):
    sheets = [sheet for sheet in sheets if sheet]
    length = sum(sheet["length"] for sheet in sheets) / 100
    closed = np.array([size for sheet in sheets for size, _, _ in sheet["closed"]])
    counts = [np.sum((closed >= low) & (closed < high)) / length for low, high in zip(GAPS, GAPS[1:])]
    corners = np.array([corner for sheet in sheets for corner in sheet["corners"]])
    line = f"{name:36} {length * 100:7.0f} widths of {np.median([sheet['width'] for sheet in sheets]):4.1f} px, gaps " + " ".join(f"{count:5.2f}" for count in counts)

    for low, high in ((45, 80), (80, 100), (100, 136)):
        own = corners[(corners[:, 0] >= low) & (corners[:, 0] < high), 1] if len(corners) else []
        line += f" | {low}-{high}° {len(own):4}: " + (" ".join(f"{value:5.2f}" for value in np.quantile(own, [0.25, 0.5, 0.75])) if len(own) else "-")

    print(line)


if __name__ == "__main__":
    print("gaps up to", GAPS[1:], "line widths, for each 100 line widths of writing")

    if sys.argv[1] == "library":
        with multiprocessing.Pool(3) as pool:
            sheets = pool.map(measure_sheet, choose_sheets())

        for paper in sorted({paper for paper, _ in sheets}):
            show(paper, [sheet for own, sheet in sheets if own == paper])
    else:
        for name in sys.argv[1:]:
            pictures = sorted((ROUNDS / name).glob("scan-*-[0-9].jpg"))

            # Pictures are named after their paper and a number.
            for paper in sorted({path.stem.rsplit("-", 1)[0] for path in pictures}):
                own = [path for path in pictures if path.stem.rsplit("-", 1)[0] == paper]
                show(f"{name} {paper}", [measure_joins(Image.open(path).convert("RGB")) for path in own])

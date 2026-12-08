"""Shuffled pairs of real scans and our renders at the same scale, for judges who are asked which is real.

    uv run --no-project --with pillow --with numpy python visual-tests/judge-pairs.py <round> <folder> <judges>

<round> holds scan-cream, scan-smooth-white and scan-copy-paper: the whole canvas after renderLines in capture.js, as its own crop can miss the ink.
Light them from the side (lightAzimuth 0), as the scans seem to be. Each judge gets a folder with their own order and sides. key.json, beside those folders, says what was what. Our paper is given the scan's average colour, as the scanner's colours are unknown.
"""

import io
import json
import pathlib
import random
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
SCANS = pathlib.Path.home() / "Documents/code/pen-playground/references/samples/mountain-of-ink/images/waterman-serenity-blue"
WRITING = (900, 190)
BARE = (460, 190)
# Number of the scan, then left and top of: one line of joined writing, another line by a different nib, bare paper.
PAPERS = {
    "scan-cream": (4, (635, 1165), (635, 1510), (1650, 1250)),
    "scan-smooth-white": (6, (660, 1150), (660, 1495), (1750, 1250)),
    "scan-copy-paper": (10, (665, 1165), (665, 1510), None),
}


def crop_scan(number, corner, size):
    scan = Image.open(next(SCANS.glob(f"wtr-serenity-blue-{number}-*"))).convert("RGB")

    return scan.crop((*corner, corner[0] + size[0], corner[1] + size[1]))


def paper_colour(picture):
    pixels = np.asarray(picture).astype(float)
    bare = pixels[..., 2] - pixels[..., 0] < 20

    return np.median(pixels[bare], axis=0)


def crop_render(round_name, paper, size, like, bare=False):
    picture = Image.open(HERE / "rounds" / round_name / f"{paper}.jpg").convert("RGB")
    pixels = np.asarray(picture).astype(float)
    rows, columns = np.nonzero((pixels[..., 0] < 130) & (pixels[..., 2] - pixels[..., 0] > 50))
    left = (columns.min() + columns.max()) // 2 - size[0] // 2
    top = rows.max() + 90 if bare else (rows.min() + rows.max()) // 2 - size[1] // 2
    crop = picture.crop((left, top, left + size[0], top + size[1]))
    matched = np.asarray(crop) * (paper_colour(like) / paper_colour(crop))
    # The scans are JPEGs, so ours is made one too.
    stored = io.BytesIO()
    Image.fromarray(np.clip(matched, 0, 255).round().astype(np.uint8)).save(stored, "JPEG", quality=92)

    return Image.open(stored).convert("RGB")


def stack(first, second):
    """A above B, at twice the size so that pixels can be seen."""
    width, height = first.size
    sheet = Image.new("RGB", (width * 2 + 60, height * 4 + 20), "#777")
    pen = ImageDraw.Draw(sheet)

    for row, (letter, picture) in enumerate((("A", first), ("B", second))):
        top = row * (height * 2 + 20)
        sheet.paste(picture.resize((width * 2, height * 2), Image.Resampling.BICUBIC), (60, top))
        pen.text((15, top + height), letter, fill="white", font_size=40)

    return sheet


def main(round_name, folder, judges):
    folder = pathlib.Path(folder)
    pairs = {}

    for paper, (number, writing, other_writing, bare) in PAPERS.items():
        real = crop_scan(number, writing, WRITING)
        pairs[f"{paper} writing"] = [("real", real), ("ours", crop_render(round_name, paper, WRITING, real))]

        if bare:
            real = crop_scan(number, bare, BARE)
            pairs[f"{paper} bare"] = [("real", real), ("ours", crop_render(round_name, paper, BARE, real, bare=True))]

    number, writing, other_writing, _ = PAPERS["scan-smooth-white"]
    pairs["both real"] = [("real", crop_scan(number, other_writing, WRITING)), ("real", crop_scan(4, PAPERS["scan-cream"][2], WRITING))]
    key = {}

    for judge in range(1, int(judges) + 1):
        target = folder / f"judge-{judge}"
        target.mkdir(parents=True)
        order = random.SystemRandom().sample(sorted(pairs), len(pairs))
        key[judge] = []

        for index, name in enumerate(order, 1):
            sides = random.SystemRandom().sample(pairs[name], 2)
            stack(sides[0][1], sides[1][1]).save(target / f"pair-{index}.png")
            key[judge].append({"pair": index, "shown": name, "A": sides[0][0], "B": sides[1][0]})

    (folder / "key.json").write_text(json.dumps(key, indent=1))

    for name, sides in pairs.items():
        stack(sides[0][1], sides[1][1]).save(folder / f"{name.replace(' ', '-')}.png")


main(*sys.argv[1:])

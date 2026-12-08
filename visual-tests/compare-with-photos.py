"""Measures real scans and our renders of the same ink at the same scale, and puts them side by side.

    uv run --no-project --with pillow --with numpy python visual-tests/compare-with-photos.py photo-1 [sheet.png]

Tones are linear light with the paper as 1.
"""

import pathlib
import sys

import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
SCANS = pathlib.Path.home() / "Documents/code/pen-playground/references/samples/mountain-of-ink/images/waterman-serenity-blue"
SIZE = (560, 320)
# Shot name, number of the scan, left and top of the crop.
TARGETS = [("scan-cream", 4, 620, 1180), ("scan-smooth-white", 6, 640, 1180), ("scan-copy-paper", 10, 650, 1180)]


def measure(picture):
    encoded = np.asarray(picture).astype(float) / 255
    light = np.where(encoded <= 0.04045, encoded / 12.92, ((encoded + 0.055) / 1.055) ** 2.4)
    blueness = encoded[..., 2] - encoded[..., 0]
    light = light / np.median(light[blueness < 0.06], axis=0)
    green = light[..., 1]
    ink = (blueness > 0.2) & (green < 0.6)

    inside = ink.copy()

    for axis in (0, 1):
        for shift in (-2, -1, 1, 2):
            inside &= np.roll(ink, shift, axis)

    tones = green[inside]
    blurred = sum(np.roll(np.roll(green, y, 0), x, 1) for y in (-1, 0, 1) for x in (-1, 0, 1)) / 9
    paper = (blueness < 0.06) & (green > 0.85)

    return {
        "red": np.median(light[inside][:, 0]),
        "green": np.median(tones),
        "blue": np.median(light[inside][:, 2]),
        "palest/darkest": np.percentile(tones, 95) / np.percentile(tones, 5),
        "grain in ink": np.std((green - blurred)[inside]) / np.median(tones),
        "grain in paper": np.std((green - blurred)[paper]),
    }


def main(round_name, sheet_path=None):
    sheet = Image.new("RGB", (SIZE[0] * 2 + 8, (SIZE[1] + 8) * len(TARGETS)))

    for row, (shot, number, left, top) in enumerate(TARGETS):
        scan = Image.open(next(SCANS.glob(f"wtr-serenity-blue-{number}-*"))).convert("RGB")
        real = scan.crop((left, top, left + SIZE[0], top + SIZE[1]))
        ours = Image.open(HERE / "rounds" / round_name / f"{shot}.jpg").convert("RGB")
        expected, found = measure(real), measure(ours)

        print(shot)

        for name in expected:
            print(f"  {name:15} real {expected[name]:.3f}  ours {found[name]:.3f}")

        sheet.paste(real, (0, row * (SIZE[1] + 8)))
        sheet.paste(ours, (SIZE[0] + 8, row * (SIZE[1] + 8)))

    if sheet_path:
        sheet.save(sheet_path)


main(*sys.argv[1:])

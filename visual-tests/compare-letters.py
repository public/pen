"""Writes the same lines with PenGPT's letters and with ours, as plain lines, for a blind test of shapes and joins only.

    uv run --no-project --with numpy,pillow python compare-letters.py <folder with PenGPT's inference/pen.py> <its hand.npz>

Both go through our own pen movement (perform-letters.js), with the same text, letter height, slant, gaps and line weight.
The pictures go to rounds/letters-ours and rounds/letters-pengpt, at life size and double, 100 and 50 microns per pixel.
"""

import json
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
X_HEIGHT_MM = 2.6
LINE_MM = 0.45
PICTURE_MM = np.array([82, 44])
# Joined-up hands whose sample phrase was easy to read and about as wide as ours. Each passage is written once, with PenGPT's default settings, and never redone.
PASSAGES = [
    ("sam", "I meant to write to you\nsooner, but the weather\nhas been so lovely here"),
    ("v9xbz", "remember to buy some\nbread and a little butter\nbefore the shops close"),
    ("j323n", "we were never sure when\nthe letter would arrive,\nonly that it would come"),
]


def split_strokes(pen, word):
    return [word[start:end, :2] * [1, -1] for start, end in pen.strokes(word)]


def measure_x_height(model, pen, writer):
    heights = [np.ptp(word[word[:, 2] == 1, 1]) for word in model.write("summer once never sour cream", writer) if len(word)]

    return np.median(heights)


def measure_slant(words):
    """Degrees from upright of the steep parts of the line."""
    steps = np.concatenate([np.diff(stroke, axis=0) for strokes in words for stroke in strokes if len(stroke) > 1])
    steps *= np.where(steps[:, 1:] < 0, -1, 1)
    angles = np.degrees(np.arctan2(steps[:, 0], steps[:, 1]))
    steep = np.abs(angles) < 50
    order = np.argsort(angles[steep])
    weight = np.cumsum(np.hypot(*steps[steep].T)[order])

    return float(angles[steep][order][np.searchsorted(weight, weight[-1] / 2)])


def draw(strokes, microns_per_pixel, box, path):
    left, bottom, right, top = box
    scale = 4 * 1000 / microns_per_pixel
    size = [round((right - left) * 1000 / microns_per_pixel), round((top - bottom) * 1000 / microns_per_pixel)]
    picture = Image.new("L", [4 * side for side in size], 250)
    pencil = ImageDraw.Draw(picture)
    radius = LINE_MM / 2 * scale

    for stroke in strokes:
        points = [((x - left) * scale, (top - y) * scale) for x, y in stroke]
        pencil.line(points, fill=35, width=round(2 * radius))

        for x, y in points:
            pencil.ellipse([x - radius, y - radius, x + radius, y + radius], fill=35)

    for millimetre in range(11):
        x, height = (3 + millimetre) * scale, (2 if millimetre % 5 == 0 else 1.2) * scale
        pencil.line([(x, picture.height - height), (x, picture.height)], fill=120, width=round(0.1 * scale))

    path.parent.mkdir(parents=True, exist_ok=True)
    picture.resize(size, Image.LANCZOS).convert("RGB").save(path)


def main():
    sys.path.insert(0, sys.argv[1])
    import pen

    model = pen.Pen(sys.argv[2])
    requests = []

    for writer, text in PASSAGES:
        written = model.write(text.replace("\n", " "), writer)
        size = X_HEIGHT_MM / measure_x_height(model, pen, writer)
        words = [[(stroke * size).tolist() for stroke in split_strokes(pen, word)] for word in written]
        slant = measure_slant([[np.array(stroke) for stroke in strokes] for strokes in words])
        requests.append({"text": text, "words": words, "slant": slant, "xHeight": X_HEIGHT_MM})
        print(writer, f"slant {slant:.0f}, words {len(written)}, empty {sum(not len(word) for word in written)}")

    answer = subprocess.run(["node", HERE / "perform-letters.js"], input=json.dumps(requests), capture_output=True, text=True, check=True).stdout

    for number, sides in enumerate(json.loads(answer), 1):
        for side, strokes in sides.items():
            points = np.concatenate([np.array(stroke) for stroke in strokes])
            middle = (points.min(0) + points.max(0)) / 2
            box = [*(middle - PICTURE_MM / 2), *(middle + PICTURE_MM / 2)]

            for name, microns_per_pixel in (("life", 100), ("double", 50)):
                draw(strokes, microns_per_pixel, box, HERE / "rounds" / f"letters-{side}" / f"reading-{name}-passage-{number}.png")


main()

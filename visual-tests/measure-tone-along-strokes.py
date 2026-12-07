"""Measures what judges noticed first and the fitting score leaves out: the pale stripe, and how much tone varies along the strokes.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-tone-along-strokes.py <round>...
Each round is a folder in rounds/ holding scan-cream, scan-smooth-white and scan-copy-paper. The scans come first.

stripe   how much darker ink is halfway to the edge than in the middle of the line, in density. 0 is flat, above 0 a pale stripe.
range    density between the palest and darkest tenth of the strokes' middles.

The stripe number grows with sharpening, so read it at the sharpening the fit found for that paper. The range does not.
Sudden steps of tone along a stroke were tried too, but could not tell the scans from our pictures.
"""

import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage
from skimage.morphology import skeletonize

HERE = pathlib.Path(__file__).parent
PAPERS = ["scan-cream", "scan-smooth-white", "scan-copy-paper"]
NAMES = ["stripe", "range"]
# The scans were sharpened by an unknown amount.
SHARPENING = [0, 1.2, 2.5]


def read(path, sharpening=0):
    """Sharpens in the same way as fit-to-scan.js."""
    encoded = np.asarray(Image.open(path).convert("RGB")) / 255
    kernel = np.outer([1, 2, 1], [1, 2, 1])[..., None] / 16
    blurred = ndimage.convolve(encoded, kernel, mode="nearest")

    return np.clip(encoded + sharpening * (encoded - blurred), 0, 1)


def measure(encoded):
    light = np.where(encoded <= 0.04045, encoded / 12.92, ((encoded + 0.055) / 1.055) ** 2.4)
    blueness = encoded[..., 2] - encoded[..., 0]
    white = np.median(light[blueness < 0.06], axis=0)
    density = -np.log(np.maximum(light[..., 1] / white[1], 0.005))
    ink = ndimage.binary_opening((blueness > 0.1) & (density > 0.5))
    pieces, count = ndimage.label(ink)
    sizes = ndimage.sum(ink, pieces, range(1, count + 1))
    ink = np.isin(pieces, 1 + np.flatnonzero(sizes > 60))
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ink)
    # Crossings and joins are darker for another reason, so stay away from them.
    joins = middle & (ndimage.convolve(middle.astype(int), np.ones((3, 3))) > 3)
    usual = np.median(depth[middle])
    clear = ndimage.distance_transform_edt(~joins) > 2 * usual
    middle &= clear & (depth > 2.5) & (depth < 1.6 * usual)

    # Each pixel of ink belongs to the nearest point of the middle.
    _, (row, column) = ndimage.distance_transform_edt(~middle, return_indices=True)
    away = np.hypot(*(np.indices(ink.shape) - [row, column]))
    reach = depth[row, column]
    half_way = ink & (away > 0.4 * reach) & (away < 0.65 * reach) & (depth > 1.5)
    core = ink & (away < 0.3 * reach)
    key = row * ink.shape[1] + column
    places = np.unique(key[middle])
    inside = ndimage.mean(np.where(core, density, 0), np.where(core, key, -1), places)
    outside = ndimage.mean(np.where(half_way, density, 0), np.where(half_way, key, -1), places)
    stripe = np.nanmedian(outside - inside)

    # Averaged over about 3 pixels, so grain does not count.
    body = np.where(ink & (away < 0.65 * reach), 1.0, 0)
    weight = ndimage.gaussian_filter(body, 1.2)
    tones = (ndimage.gaussian_filter(body * density, 1.2) / np.maximum(weight, 1e-6))[middle]

    return {
        "stripe": stripe,
        "range": np.quantile(tones, 0.9) - np.quantile(tones, 0.1),
        "places": len(places),
    }


def describe(name, encoded):
    half = encoded.shape[1] // 2
    whole = measure(encoded)
    left, right = measure(encoded[:, :half]), measure(encoded[:, half:])
    cells = [f"{whole[key]:7.2f} ({left[key]:5.2f} {right[key]:5.2f})" for key in NAMES]
    print(f"{name:26}" + "".join(cells) + f"{whole['places']:7}")


def main():
    print("Each number is for the whole picture, then its left and right halves. Gaps smaller than between halves mean nothing.")

    for paper in PAPERS:
        print(f"\n{paper:26}" + "".join(f"{name:>21}" for name in NAMES) + " places")
        describe("real scan", read(HERE / "targets" / f"{paper}.png"))

        for name in sys.argv[1:]:
            for sharpening in SHARPENING:
                describe(f"{name} sharpened {sharpening}", read(HERE / "rounds" / name / f"{paper}.jpg", sharpening))


if __name__ == "__main__":
    main()

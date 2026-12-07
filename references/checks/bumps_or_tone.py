"""Splits the variation of bare paper in flat scans into bumps and uneven tone.

Light from one side shades bumps most along its own direction, as sin² of the angle, while tone varies alike in all directions.
So in each band of wave sizes, the part that changes with direction is bumps and the rest is tone. Fibres that line up also
give a direction, and a blurred lamp hides some bumps, so the split is a guide.

Usage: bumps_or_tone.py name=picture@microns-per-pixel ...
"""

import sys

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
WINDOW_MM = 3.7
BANDS = [(0.12, 0.2), (0.2, 0.3), (0.3, 0.5), (0.5, 0.9), (0.9, 1.9)]


def read_linear(path):
    encoded = np.asarray(Image.open(path).convert("RGB")).astype(np.float64) / 255

    return np.where(encoded <= 0.04045, encoded / 12.92, ((encoded + 0.055) / 1.055) ** 2.4)


def bare_windows(picture, size):
    """Squares with no ink, printed dots or edges in them."""
    green = picture[..., 1]
    paper = np.median(green[green > np.percentile(green, 40)])
    spread = np.median(np.abs(green - paper)) * 1.48
    usual_tint = np.median(picture[..., 2] / np.maximum(green, 1e-3))
    windows = []

    for top in range(0, green.shape[0] - size, size // 2):
        for left in range(0, green.shape[1] - size, size // 2):
            part = green[top : top + size, left : left + size]
            tint = np.abs(picture[top : top + size, left : left + size, 2] / np.maximum(part, 1e-3) - usual_tint).mean()

            if part.min() > paper - 8 * spread and part.min() > paper * 0.75 and tint < 0.05 and abs(part.mean() / paper - 1) < 0.06:
                windows.append(part / part.mean() - 1)

    return windows


def describe(name, picture, microns):
    size = round(WINDOW_MM * 1000 / microns)
    windows = bare_windows(picture, size)

    if len(windows) < 12:
        print(f"{name}: only {len(windows)} bare squares, skipped")
        return

    taper = np.hanning(size)[:, None] * np.hanning(size)[None, :]
    power = np.zeros((size, size))

    for window in windows:
        power += np.abs(np.fft.fft2((window - window.mean()) * taper)) ** 2

    power /= len(windows) * (taper**2).mean() * size**4
    along = np.fft.fftfreq(size, microns / 1000)
    across, down = np.meshgrid(along, along)
    waves = np.hypot(across, down)
    angle = np.arctan2(down, across)
    print(f"{name}: {len(windows)} squares, all {100 * np.mean([window.std() for window in windows]):.2f}%")

    for narrow, wide in BANDS:
        ring = (waves >= 1 / wide) & (waves < 1 / narrow)

        if 1 / narrow > 0.5 / (microns / 1000) * 1.05:
            continue

        terms = np.stack([np.ones(ring.sum()), np.cos(2 * angle[ring]), np.sin(2 * angle[ring])], axis=-1)
        even, cosine, sine = np.linalg.lstsq(terms, power[ring], rcond=None)[0]
        directed = np.hypot(cosine, sine)
        total = 100 * np.sqrt(power[ring].sum())
        share = min(1, directed / even)
        print(
            f"  {narrow}-{wide} mm: {total:.2f}%  bumps {total * np.sqrt(share):.2f}  tone {total * np.sqrt(1 - share):.2f}"
            f"  strongest at {np.degrees(np.arctan2(sine, cosine)) / 2:.0f} degrees"
        )


for argument in sys.argv[1:]:
    name, rest = argument.split("=", 1)
    path, microns = rest.rsplit("@", 1)
    describe(name, read_linear(path), float(microns))

"""Compares bare paper from the playground with a flat scan of white paper (ambientCG Paper001, tagged 600 dpi).

Usage: bare_paper.py scan.png folder-of-our-pictures output.png
Ours must be drawn at the scan's 42.3 microns per pixel, with light from the top of the picture.
"""

import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw

SCAN_MICRONS = 25400 / 600
SIZES = [SCAN_MICRONS, 58, 100, 200]
# Bumps between each pair of widths, in mm per wave.
BANDS = [(0.1, 0.2), (0.2, 0.4), (0.4, 0.8), (0.8, 1.6), (1.6, 3.2)]
OURS = ["flat", "default", "default-high-light", "notepad", "sliders", "rough-12", "rough-20", "rough-28", "rough-40"]
SHOWN = {"default": "Ours, default", "sliders": "Ours, fine grain (0.49, 0.12 mm)", "rough-20": "Ours, roughest (1.0, 0.2 mm)"}


def read_linear(path):
    encoded = np.asarray(Image.open(path).convert("RGB")).astype(np.float64).mean(axis=2) / 255
    linear = np.where(encoded <= 0.04045, encoded / 12.92, ((encoded + 0.055) / 1.055) ** 2.4)
    middle_y, middle_x = linear.shape[0] // 2, linear.shape[1] // 2

    return linear[middle_y - 600 : middle_y + 600, middle_x - 600 : middle_x + 600]


def frequencies(size, microns):
    along = np.fft.fftfreq(size, microns / 1000)

    return np.hypot(along[:, None], along[None, :])


def level(picture):
    """Brightness relative to its surroundings, without changes wider than 5 mm."""
    rows, columns = np.mgrid[-1 : 1 : 1j * len(picture), -1 : 1 : 1j * len(picture)]
    terms = np.stack([np.ones_like(rows), rows, columns, rows * columns, rows**2, columns**2], axis=-1).reshape(-1, 6)
    # The lamp and lens shade the sheet smoothly from side to side, which would otherwise leave a step at the edges.
    shading = (terms @ np.linalg.lstsq(terms, picture.ravel(), rcond=None)[0]).reshape(picture.shape)
    relative = picture / shading - 1
    spectrum = np.fft.fft2(relative)
    spectrum[frequencies(len(picture), SCAN_MICRONS) < 1 / 5] = 0

    return np.fft.ifft2(spectrum).real


def resize(picture, microns):
    size = round(len(picture) * SCAN_MICRONS / microns)

    return np.asarray(Image.fromarray(picture.astype(np.float32)).resize((size, size), Image.BOX))


def alike(picture, down, across):
    first = picture[: len(picture) - down, : len(picture) - across]
    second = picture[down:, across:]

    return (first * second).mean() / picture.var()


def describe(name, picture):
    waves = frequencies(len(picture), SCAN_MICRONS)
    power = np.abs(np.fft.fft2(picture)) ** 2 / picture.size**2
    contrast = [100 * resize(picture, size).std() for size in SIZES]
    bands = [100 * np.sqrt(power[(waves > 1 / wide) & (waves <= 1 / narrow)].sum()) for narrow, wide in BANDS]
    across = [alike(picture, 0, step) for step in (1, 2, 4, 8)]
    down = [alike(picture, step, 0) for step in (1, 2, 4, 8)]
    skew = ((picture / picture.std()) ** 3).mean()

    print(f"{name:20s} contrast% {np.round(contrast, 2)} bands% {np.round(bands, 2)} across {np.round(across, 2)} down {np.round(down, 2)} skew {skew:.2f}")


def crop_for_sheet(picture, microns, shown_size, boost):
    part = resize(picture, microns)
    enlarge = 2 if microns < 100 else 1
    part = part[: shown_size // enlarge, : shown_size // enlarge]
    shades = np.clip(225 + part * 225 / 2.2 * boost, 0, 255).astype(np.uint8)

    return Image.fromarray(shades).resize((shown_size, shown_size), Image.NEAREST)


def draw_sheet(pictures, output):
    tile, gap, top = 480, 12, 26
    rows = [(58, 1, "58 microns per pixel, enlarged twice, real contrast"), (58, 5, "The same, contrast x5"), (100, 5, "100 microns per pixel (life size), contrast x5")]
    sheet = Image.new("L", ((tile + gap) * len(pictures), (tile + top + gap) * len(rows)), 255)
    draw = ImageDraw.Draw(sheet)

    for row, (microns, boost, title) in enumerate(rows):
        for column, (name, picture) in enumerate(pictures.items()):
            x, y = column * (tile + gap), row * (tile + top + gap)
            sheet.paste(crop_for_sheet(picture, microns, tile, boost), (x, y + top))
            draw.text((x + 2, y + 6), f"{name}. {title}", fill=0)
            ruler = round(5000 / microns * (2 if microns < 100 else 1))
            draw.rectangle([x + 10, y + top + tile - 26, x + 10 + ruler + 46, y + top + tile - 6], fill=255)
            draw.rectangle([x + 14, y + top + tile - 12, x + 14 + ruler, y + top + tile - 10], fill=0)
            draw.text((x + 20 + ruler, y + top + tile - 21), "5 mm", fill=0)

    sheet.save(output)


def main():
    scan, folder, output = sys.argv[1:4]
    pictures = {"scan": level(read_linear(scan))}

    for name in OURS:
        pictures[name] = level(read_linear(pathlib.Path(folder) / f"{name}.jpg"))

    print("contrast at", [round(size) for size in SIZES], "microns; bands", BANDS, "mm; alike at 42, 85, 169, 339 microns")

    for name, picture in pictures.items():
        describe(name, picture)

    draw_sheet({"Real paper, scanned": pictures["scan"], **{title: pictures[name] for name, title in SHOWN.items()}}, output)


main()

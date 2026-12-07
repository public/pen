"""Finds sheen in a flat scan of dried ink, whatever its colour.

Thicker dye lets less light back in every colour. So where ink gets thicker but one colour gets brighter, that light came off the surface.
Sheen is looked for in the colour the ink absorbs most, such as red for blue ink, and thickness is read from the other two.
"""

import numpy as np
from scipy import ndimage

# Shares of paper white.
FAINTEST_SHEEN = 0.025
LEAST_GAIN = 1.5
THINNEST_INK = 0.12
BINS = 60
# In pixels. Pixels at the outline are part paper, which looks like sheen.
EDGE_PIXELS = 2.5
# Printed dots are smaller than this.
SMALLEST_PATCH = 160


def read_light(picture):
    """Light coming back in each colour, with paper white as 1."""
    encoded = np.asarray(picture.convert("RGB")).astype(np.float32) / 255
    light = np.where(encoded <= 0.04045, encoded / 12.92, ((encoded + 0.055) / 1.055) ** 2.4)
    brightness = light.min(2)
    paper = np.median(light[brightness > np.percentile(brightness, 98) * 0.8], axis=0)

    # JPEG stores colour at half size, so single pixels of colour mean nothing.
    return np.stack([ndimage.gaussian_filter(light[..., channel] / paper[channel], 1) for channel in range(3)], -1)


def is_flat_scan(light):
    """Photos have a table or a pen round the paper; scans have paper at every side."""
    paper = light.min(2) > 0.6
    sides = np.concatenate([paper[:20].ravel(), paper[-20:].ravel(), paper[:, :20].ravel(), paper[:, -20:].ravel()])

    return sides.mean() > 0.9 and paper.mean() > 0.35


def find_ink(light):
    """How many pixels inside the ink each pixel is, and how much the ink absorbs there in each colour."""
    density = -np.log10(np.clip(light, 0.003, 1))
    strongest = density.max(2)
    ink = ndimage.binary_fill_holes(ndimage.binary_opening(strongest > THINNEST_INK, iterations=2)) & (strongest > THINNEST_INK / 2)

    return ndimage.distance_transform_edt(ink), density


def read_plain_colour(light):
    """The ink's mix of colours where it has no sheen. Meant for copy paper, which soaks up the dye that would shine."""
    depth, density = find_ink(light)
    inside = depth > EDGE_PIXELS

    if inside.sum() < 3000:
        return None

    mix = np.median(density[inside], axis=0)

    return mix / mix.max()


def can_judge(plain):
    """Yellow and orange inks absorb too little red and green to read thickness from, and black and brown ones absorb everything alike."""
    return plain is not None and int(np.argmax(plain)) != 2 and np.sort(plain)[1] < 0.9 and plain.min() < 0.8


def find_sheen(light, plain):
    """Returns depth inside the ink, how thick the ink looks, the light beyond what dye gives in the colour it absorbs most, and where that is sheen."""
    depth, density = find_ink(light)
    inside = depth > EDGE_PIXELS
    shining = int(np.argmax(plain))
    others = [channel for channel in range(3) if channel != shining]

    if inside.sum() < 3000:
        return depth, np.zeros_like(depth), np.zeros_like(depth), np.zeros_like(inside)

    thickness = (density[..., others] / np.maximum(plain[others], 0.15)).max(2)
    edges = np.unique(np.percentile(thickness[inside], np.linspace(0, 100, BINS + 1)))
    bins = np.clip(np.digitize(thickness, edges) - 1, 0, len(edges) - 2)
    values = light[..., shining]
    usual = np.array([np.percentile(values[inside & (bins == number)], 10) if (inside & (bins == number)).any() else 1 for number in range(len(edges) - 1)])
    dye_only = np.minimum.accumulate(usual)[bins]
    extra = np.where(inside, values - dye_only, 0)
    marked = inside & (extra > FAINTEST_SHEEN) & (values > LEAST_GAIN * np.maximum(dye_only, 0.005))
    # The colour the ink absorbs most is no longer its darkest. Dyes that separate as they dry change the mix, but rarely this much.
    marked &= values > 1.1 * light[..., others].min(2)
    marked = ndimage.binary_opening(marked)
    labels, count = ndimage.label(marked)
    sizes = np.bincount(labels.ravel(), minlength=count + 1)
    sizes[0] = 0

    return depth, thickness, extra, (sizes >= SMALLEST_PATCH)[labels]


def describe_sheen(light, plain, microns):
    """Where the sheen is, how wide its bands are, how sharply they end, and its colour. Lengths in mm, light as a share of paper white."""
    depth, thickness, extra, sheen = find_sheen(light, plain)
    inside = depth > EDGE_PIXELS
    share = float(sheen.sum() / max(inside.sum(), 1))
    found = {"share": share, "inked": float(inside.mean())}

    if inside.sum() < 3000 or sheen.sum() < 500:
        return found

    millimetres = microns / 1000
    outline = (depth > EDGE_PIXELS) & (depth <= EDGE_PIXELS + 0.15 / millimetres)
    middle = depth > EDGE_PIXELS + 0.5 / millimetres
    within = ndimage.distance_transform_edt(sheen)
    ridge = sheen & (within == ndimage.maximum_filter(within, 5)) & (within > 1.5)
    beyond = ndimage.distance_transform_edt(~sheen)
    signed = np.where(sheen, within - 0.5, 0.5 - beyond)
    steps = np.arange(-12, 12.5)
    away = depth > 14
    across = [float(np.median(extra[away & (np.abs(signed - step) < 0.5)])) if (away & (np.abs(signed - step) < 0.5)).sum() > 200 else None for step in steps]
    core = sheen & (extra > np.percentile(extra[sheen], 50))
    plainly = inside & ~sheen & (beyond > 4)
    order = np.argsort(np.argsort(thickness[inside])) * 10 // inside.sum()

    return found | {
        "outline": float(sheen[outline].mean()),
        "middle": float(sheen[middle].mean()) if middle.sum() > 2000 else None,
        "width": [float(2 * value * millimetres) for value in np.percentile(within[ridge], [25, 50, 75])] if ridge.sum() > 10 else None,
        "across": across,
        "colour": [float(value) for value in np.median(light[core], axis=0)],
        "strongest": [float(value) for value in np.median(light[sheen & (extra > np.percentile(extra[sheen], 90))], axis=0)],
        "body": [float(value) for value in np.median(light[plainly], axis=0)] if plainly.sum() > 500 else None,
        "byThickness": [float(sheen[inside][order == tenth].mean()) for tenth in range(10)],
        # Fine speckle inside the sheen, against its own strength.
        "speckle": float((extra - ndimage.gaussian_filter(extra, 3))[core].std() / extra[core].mean()),
    }

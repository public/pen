"""How ink changes colour as it gets thicker, read from the middle of written lines.

A single dye under our drawing formula can only move along one path of colours, from paper to its darkest. Each place on a line is turned back into
the amount of absorption that our formula would need to give its colour. For a single dye, the three channels of that amount keep the same proportions.
"""

import numpy as np
from ink_edges import read_strength
from scipy import ndimage
from skimage.morphology import skeletonize

STEPS = 12
# As in scene-renderer.js, for dry ink.
INTERNAL_REFLECTION = 0.25
TO_XYZ = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
AMOUNTS = np.linspace(0, 9, 4000)


def to_light(pixels):
    values = np.asarray(pixels, np.float64) / 255

    return np.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def darken(amount, paper):
    """Light back from inked paper, as a share of plain paper. An amount of 1 absorbs all but 1/e of light on its way in and out."""
    through = np.exp(-amount)

    return through * (1 - INTERNAL_REFLECTION * paper) / (1 - INTERNAL_REFLECTION * paper * through)


def find_amount(share, paper):
    return np.stack([np.interp(-share[..., channel], -darken(AMOUNTS, paper[channel]), AMOUNTS) for channel in range(3)], -1)


def to_lab(light):
    """Lightness, green to red, and blue to yellow, as people see them. A difference of 2 is just visible side by side, 10 is obvious."""
    scaled = np.maximum(light @ TO_XYZ.T / TO_XYZ.sum(1), 0)
    curved = np.where(scaled > 0.008856, np.cbrt(scaled), 7.787 * scaled + 16 / 116)

    return np.stack([116 * curved[..., 1] - 16, 500 * (curved[..., 0] - curved[..., 1]), 200 * (curved[..., 1] - curved[..., 2])], -1)


def read_colours(picture):
    """Colours from pale to dark as shares of the paper's light, with the paper. Only the middle of lines counts, away from the softened edges."""
    strength, _, paper = read_strength(picture)
    light = to_light(picture.convert("RGB"))
    white = to_light(paper)
    ink = ndimage.binary_opening(strength > 0.25)
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ink) & (depth >= 3)

    if middle.sum() < 1500:
        return None

    core = (depth >= 2.5).astype(float)
    weight = ndimage.gaussian_filter(core, 1)
    shares = np.stack([(ndimage.gaussian_filter(core * light[..., channel], 1) / np.maximum(weight, 1e-6))[middle] / white[channel] for channel in range(3)], 1)
    # By lightness as people see it, so that no one channel decides the order.
    order = np.argsort(-to_lab(shares * white)[:, 0])
    # The ends are printed dots, dirt and crossings.
    parts = np.array_split(order[int(0.02 * len(order)) : int(0.98 * len(order))], STEPS)

    return np.array([np.median(shares[part], 0) for part in parts]), white

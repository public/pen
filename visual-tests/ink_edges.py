"""How far ink outlines wander from a smooth line, in microns, at three sizes of wobble.

The outline is where the ink is half as strong as it usually is in that picture. Medians are used, so corners hardly count.
Spikes are the share of the outline that stands out more than four times the usual wobble: few for an even wobble, more for lone spikes.
"""

import numpy as np
from scipy import ndimage
from skimage import measure

# Smoothing along the outline, in pixels. Each wobble is what one smoothing keeps and the next removes.
SMOOTHINGS = [1, 2, 4, 8]
NAMES = ["fine", "medium", "coarse"]
# Leaves out printed dots.
SHORTEST_OUTLINE = 120


def read_strength(picture):
    """How inky each pixel is: 0 for the paper's usual colour, 1 for the ink's. Also how many levels of grey lie between the two."""
    pixels = np.asarray(picture.convert("RGB")).astype(np.float32)
    paper = np.median(pixels[::7, ::7].reshape(-1, 3), 0)
    difference = paper - pixels
    size = difference.mean(2)
    inked = size > max(12, np.quantile(size, 0.995) / 2)
    ink = np.median(difference[inked], 0)
    contrast = float(np.linalg.norm(ink))

    return difference @ ink / contrast**2, contrast, paper


def measure_edges(picture, microns):
    strength, contrast, _ = read_strength(picture)
    wobbles = [[] for _ in NAMES]

    for outline in measure.find_contours(ndimage.gaussian_filter(strength, 0.6), 0.5):
        along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(outline, axis=0).T))])

        if along[-1] < SHORTEST_OUTLINE:
            continue

        even = np.arange(0, along[-1], 0.5)
        points = np.stack([np.interp(even, along, outline[:, axis]) for axis in (0, 1)], 1)
        mode = "wrap" if np.allclose(outline[0], outline[-1]) else "nearest"
        smooth = [ndimage.gaussian_filter1d(points, size * 2, axis=0, mode=mode) for size in SMOOTHINGS]
        direction = np.gradient(smooth[-1], axis=0)
        outwards = np.stack([-direction[:, 1], direction[:, 0]], 1) / np.maximum(np.hypot(*direction.T), 1e-6)[:, None]

        for index, wobble in enumerate(wobbles):
            offset = ((smooth[index] - smooth[index + 1]) * outwards).sum(1) * microns
            # Smoothing also pulls a curve inwards. That changes slowly along the line, unlike wobble.
            wobble.append(offset - ndimage.gaussian_filter1d(offset, SMOOTHINGS[index + 1] * 4, mode=mode))

    if not wobbles[0]:
        return None

    every = [np.concatenate(wobble) for wobble in wobbles]
    usual = [1.48 * float(np.median(np.abs(wobble))) for wobble in every]

    return {
        **dict(zip(NAMES, usual)),
        "spikes": float(np.mean(np.abs(every[0]) > 4 * usual[0])),
        "contrast": contrast,
        "length": len(every[0]) / 2 * microns / 1000,
    }

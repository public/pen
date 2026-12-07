"""How dark ink is just inside its outline, against its own middle, and how pale the paper is just outside.

Scanners sharpen. That darkens the ink along the outline, but it also brightens the paper beside it by about as much, while a real rim of dried
dye leaves the paper alone. So both are measured, as shares of the step from paper to ink: 0.1 means a tenth darker, or a tenth paler, than expected.

Only lines at least ten pixels wide are read, away from where lines meet or end, so that the rim and the middle can be told apart.
"""

import numpy as np
from ink_edges import SHORTEST_OUTLINE, read_strength
from scipy import ndimage
from skimage import measure
from skimage.morphology import skeletonize

# Pixels from the outline. Below 0 is paper.
PLACES = np.arange(-6, 5.01, 0.5)
NARROWEST_HALF, WIDEST_HALF = 5, 16
FEWEST = 300


def measure_rims(picture):
    strength, _, _ = read_strength(picture)
    # Brightness only. JPEG blurs colour, so single channels show rims that are not there.
    light = np.asarray(picture.convert("L")).astype(np.float32)
    ink = ndimage.binary_opening(strength > 0.5)
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ink)
    neighbours = ndimage.convolve(middle.astype(int), np.ones((3, 3), int))
    meetings = middle & ((neighbours > 3) | (neighbours == 2))
    _, nearest = ndimage.distance_transform_edt(~middle, return_indices=True)
    from_meeting = ndimage.distance_transform_edt(~meetings)
    found = []

    for outline in measure.find_contours(ndimage.gaussian_filter(strength, 0.6), 0.5):
        if len(outline) < SHORTEST_OUTLINE:
            continue

        smooth = ndimage.gaussian_filter1d(outline, 3, axis=0, mode="nearest")[4:-4:2]
        points = outline[4:-4:2]
        direction = np.gradient(smooth, axis=0)
        inwards = np.stack([-direction[:, 1], direction[:, 0]], 1) / np.maximum(np.hypot(*direction.T), 1e-6)[:, None]
        ahead = ndimage.map_coordinates(strength, (points + 2 * inwards).T, order=1)
        behind = ndimage.map_coordinates(strength, (points - 2 * inwards).T, order=1)

        if np.median(ahead - behind) < 0:
            inwards = -inwards

        at = np.clip(np.round(points + 1.5 * inwards).astype(int), 0, np.array(ink.shape) - 1)
        row, column = nearest[:, at[:, 0], at[:, 1]]
        half = depth[row, column]
        good = (half >= NARROWEST_HALF) & (half <= WIDEST_HALF) & (from_meeting[row, column] > 2 * half)

        if not good.any():
            continue

        points, inwards, row, column, half = points[good], inwards[good], row[good], column[good], half[good]
        where = points[:, None] + PLACES[None, :, None] * inwards[:, None]
        values = ndimage.map_coordinates(light, where.reshape(-1, 2).T, order=1).reshape(where.shape[:2])
        # The middle of the line, which neither the outline nor sharpening reaches.
        inner = points[:, None] + (half[:, None] * np.array([0.7, 0.85, 1.0]))[..., None] * inwards[:, None]
        centre = ndimage.map_coordinates(light, inner.reshape(-1, 2).T, order=1).reshape(inner.shape[:2]).mean(1)
        paper = values[:, :3].mean(1)
        clear = ndimage.map_coordinates(strength, where[:, 0].T, order=1) < 0.1
        found.append(np.column_stack([values, centre, paper, half])[clear])

    found = np.concatenate(found) if found else np.zeros((0, len(PLACES) + 3))

    if len(found) < FEWEST:
        return None

    values, centre, paper, half = found[:, : len(PLACES)], found[:, -3], found[:, -2], found[:, -1]
    # Compared place by place, then the median, so that tone changes along the line do not count.
    across = np.median((paper[:, None] - values) / np.maximum(paper - centre, 20)[:, None], 0)

    return {
        "profile": np.round(across, 3).tolist(),
        "rim": float(across[(PLACES > 0.4) & (PLACES < 4.1)].max() - 1),
        "halo": float(-across[(PLACES < -0.4) & (PLACES > -4.1)].min()),
        "paper": float(np.median(paper)),
        "step": float(np.median(paper - centre)),
        "half": float(np.median(half)),
        "places": len(found),
    }

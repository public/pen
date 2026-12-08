"""Places where two lines cross, how much darker the ink is there, and how that darkness ends along the lines.

A crossing is a place where a circle around it meets ink exactly four times, as two lines that each run nearly straight through, at 45 degrees or more to each other.
Tone is read along the middle of each of the four arms, in line widths from the crossing, as a share of the same arm further out.
"""

import numpy as np
from ink_pooling import read_density
from scipy import ndimage
from skimage.morphology import skeletonize

# In line widths.
CIRCLE = 1.6
DISTANCES = np.arange(0, 2.61, 0.1)
PLAIN = DISTANCES > 1.75
TURNS = np.linspace(0, 2 * np.pi, 120, endpoint=False)


def find_arms(ink, row, column, radius):
    """The directions in which ink leaves a place."""
    around = ndimage.map_coordinates(ink.astype(np.float32), [row + radius * np.sin(TURNS), column + radius * np.cos(TURNS)], order=1) > 0.5

    if around.all() or not around.any():
        return []

    start = int(np.flatnonzero(~around)[0])
    arcs, count = ndimage.label(np.roll(around, -start))

    return [(TURNS[int(np.mean(np.flatnonzero(arcs == index))) % 120] + TURNS[start]) % (2 * np.pi) for index in range(1, count + 1)]


def turn_between(first, second):
    return abs((first - second + np.pi) % (2 * np.pi) - np.pi)


def find_crossings(ink, width):
    middle = skeletonize(ink)
    joins = middle & (ndimage.convolve(middle.astype(int), np.ones((3, 3), int)) > 3)
    # One crossing often gives two joins, less than a line width apart.
    groups, count = ndimage.label(ndimage.binary_dilation(joins, iterations=max(1, round(0.4 * width))))
    found = []

    for row, column in ndimage.center_of_mass(joins, groups, range(1, count + 1)):
        reach = 2.7 * width

        if not (reach < row < ink.shape[0] - reach and reach < column < ink.shape[1] - reach):
            continue

        near, far = (sorted(find_arms(ink, row, column, part * width)) for part in (CIRCLE, 2.4))

        if len(near) != 4 or len(far) != 4:
            continue

        straight = min(turn_between(near[0], near[2]), turn_between(near[1], near[3])) > np.radians(150)
        crossing = turn_between(near[0], near[1])

        if straight and np.radians(45) < min(crossing, np.pi - crossing):
            found.append((row, column, near, far, float(np.degrees(min(crossing, np.pi - crossing)))))

    return found


def read_arm(smooth, row, column, near, far, width):
    """Follows the arm through its directions at the two circles, as it may bend."""
    turn = (far - near + np.pi) % (2 * np.pi) - np.pi
    directions = near + turn * np.clip((DISTANCES - CIRCLE) / (2.4 - CIRCLE), 0, 1.3)

    return ndimage.map_coordinates(smooth, [row + DISTANCES * width * np.sin(directions), column + DISTANCES * width * np.cos(directions)], order=1)


def measure_crossings(picture):
    strength, density, usual = read_density(picture)
    ink = ndimage.binary_opening(strength > 0.35)
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ink)

    if middle.sum() < 200:
        return []

    width = 2 * float(np.median(depth[middle]))
    smooth = ndimage.gaussian_filter(density, 0.6)
    crossings = []

    for row, column, near, far, angle in find_crossings(ink, width):
        arms = np.array([read_arm(smooth, row, column, *pair, width) for pair in zip(near, far)])
        plain = arms[:, PLAIN].mean(1)

        # Two lines that only touch are thinner between them.
        if depth[round(row) - 1 : round(row) + 2, round(column) - 1 : round(column) + 2].max() < 0.5 * width:
            continue

        # An arm that leaves the ink says nothing.
        if arms.min() < 0.3 * usual:
            continue

        shares = np.log(arms / plain[:, None])
        # The largest drop within 0.3 line widths, where the other line's edge should be. Grain alone gives some, so the same is read further out.
        drops = shares[:, :-3] - shares[:, 3:]

        crossings.append({"row": float(row), "column": float(column), "width": width, "angle": angle, "plain": plain.tolist(), "centre": float(arms[:, :3].mean()), "drop": float(drops[:, 2:9].max(1).mean()), "drop further out": float(drops[:, 15:22].max(1).mean()), "arms": (arms / plain[:, None]).round(3).tolist()})

    return crossings

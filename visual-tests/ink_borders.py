"""Sharp borders between pale and dark ink along a line, and how far they are from where lines meet.

Tone is read along the middle of the line, as in ink_pooling.py. A border is a change of at least a third between two stretches
of about 0.5 mm, most of it within 0.2 mm, and several times larger than the change within either stretch.
Each border is one of three kinds. Wider: the line is at least 15% wider on the dark side, from a second pass or a pressed nib. Tip: the pale side runs on to
a free end of the line within three widths. Alike: neither, so the ink must have moved or been laid down unevenly in a line of even width.
Nothing is read within one line width of where lines meet or end.

Distances are along the line, in line widths, from the nearest place where lines meet. Every place on the line is counted the same way, so that
borders can be compared with what chance would give.
"""

import numpy as np
from ink_pooling import read_density
from scipy import ndimage
from skimage.morphology import skeletonize

SMALLEST_STEP = 0.35
# Pixels of about 58 microns.
GAP = 2
FAR = 10
# Line widths from a meeting place. Closer than the first, the two lines' own ink overlaps.
DISTANCES = [1, 2, 3, 4, 6, 100]
NEIGHBOURS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def follow(pieces, boxes, index):
    """The pixels of one piece of the middle, from one end to the other."""
    down, right = boxes[index - 1]
    places = {(int(row) + down.start, int(column) + right.start) for row, column in zip(*np.nonzero(pieces[down, right] == index))}
    ends = [place for place in places if sum((place[0] + a, place[1] + b) in places for a, b in NEIGHBOURS) == 1]

    if not ends:
        return []

    path = [ends[0]]
    places.discard(ends[0])

    while True:
        row, column = path[-1]
        # Straight neighbours first, so that corners are not skipped.
        following = [(row + a, column + b) for a, b in sorted(NEIGHBOURS, key=lambda step: abs(step[0]) + abs(step[1])) if (row + a, column + b) in places]

        if not following:
            return path

        path.append(following[0])
        places.discard(following[0])


def measure_borders(picture):
    strength, density, _ = read_density(picture)
    ink = ndimage.binary_opening(strength > 0.35)
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ink)
    joins = middle & (ndimage.convolve(middle.astype(int), np.ones((3, 3), int)) > 3)
    width = 2 * float(np.median(depth[middle]))
    core = np.where(ink & (depth > 0.25 * width), 1.0, 0.0)
    weight = ndimage.gaussian_filter(core, 1)
    smooth = np.log(np.maximum(ndimage.gaussian_filter(core * density, 1) / np.maximum(weight, 1e-6), 0.05))
    pieces, count = ndimage.label(middle & ~ndimage.binary_dilation(joins, np.ones((3, 3))), np.ones((3, 3)))
    boxes = ndimage.find_objects(pieces)
    near_join = ndimage.distance_transform_edt(~joins) < 3.5
    all_places, borders, dark_faces_join, sizes = [], [], [], []
    kinds = {"wider": 0, "tip": 0, "alike": 0}
    halves = ndimage.gaussian_filter(np.where(middle, depth, 0.0), 1) / np.maximum(ndimage.gaussian_filter(middle.astype(float), 1), 1e-6)
    length = 0

    for index in range(1, count + 1):
        path = follow(pieces, boxes, index)

        if len(path) < 2 * FAR + 4:
            continue

        rows, columns = np.array(path).T
        tone = smooth[rows, columns]
        along = np.concatenate([[0], np.cumsum(np.hypot(np.diff(rows), np.diff(columns)))])
        length += along[-1]
        starts, stops = near_join[rows[0], columns[0]], near_join[rows[-1], columns[-1]]
        to_start = along if starts else np.full(len(along), np.inf)
        to_stop = along[-1] - along if stops else np.full(len(along), np.inf)
        nearest = np.minimum(to_start, to_stop) / width
        inside = np.arange(FAR, len(path) - FAR)
        before = np.array([tone[i - FAR : i - GAP + 1] for i in inside])
        after = np.array([tone[i + GAP : i + FAR + 1] for i in inside])
        step = after.mean(1) - before.mean(1)
        across = tone[inside + GAP] - tone[inside - GAP]
        # The change from one end of each stretch to the other.
        drift = np.maximum(np.abs(after[:, -3:].mean(1) - after[:, :3].mean(1)), np.abs(before[:, -3:].mean(1) - before[:, :3].mean(1)))
        all_places.extend(nearest[inside])
        peak = np.abs(step) == ndimage.maximum_filter1d(np.abs(step), 2 * FAR + 1)

        for at in np.flatnonzero(peak & (np.abs(step) > SMALLEST_STEP) & (across / np.where(step == 0, 1, step) > 0.6) & (drift < 0.4 * np.abs(step))):
            place = inside[at]
            borders.append(nearest[place])
            sizes.append(abs(step[at]))

            first, second = np.median(halves[rows, columns][place - FAR : place - GAP + 1]), np.median(halves[rows, columns][place + GAP : place + FAR + 1])
            darker, paler = (second, first) if step[at] > 0 else (first, second)
            pale_at_start = step[at] > 0
            to_tip = (along[place] if pale_at_start else along[-1] - along[place]) if not (starts if pale_at_start else stops) else np.inf
            kinds["wider" if darker > 1.15 * paler else "tip" if to_tip < 3 * width else "alike"] += 1

            if np.isfinite(nearest[place]):
                dark_faces_join.append(bool((step[at] < 0) == (to_start[place] < to_stop[place])))

    if length < 400:
        return None

    edges = [0, *DISTANCES]

    return {
        "width": width,
        "length": float(length / width),
        "borders": len(borders),
        "places by distance": np.histogram(np.minimum(all_places, 99), edges)[0].tolist(),
        "borders by distance": np.histogram(np.minimum(borders, 99), edges)[0].tolist(),
        "dark faces join": [int(np.sum(dark_faces_join)), len(dark_faces_join)],
        "kinds": kinds,
        "size": float(np.median(sizes)) if sizes else None,
    }

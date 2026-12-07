"""Where along written lines ink is pale or dark, read from the middle of the line so that edges and sharpening hardly count.

Tone is the log of how dense the ink is against the usual density on the same picture: 0.1 is about 10% denser.

Slopes are tone per mm along straight bits of line, by the direction they run. Ink draining downhill makes upright bits darker downwards and level
bits the same from left to right. Ink carried along with the pen makes both change, as level bits are nearly all written left to right.

Sides compare the two halves of one line: the lower against the upper on level bits, the right against the left on upright bits. The pen passes both
at the same moment, so neither its speed nor the order of strokes can make them differ. Arches and bowls are level bits at the top and bottom of
letters, away from free ends.

By direction compares upright, rising and falling bits in the middle of letters. Broad-edged nibs also make these differ.
"""

import numpy as np
from ink_edges import read_strength
from scipy import ndimage
from skimage.morphology import skeletonize

# Pixels either side of a place that tell which way the line runs there.
NEARBY = 6
SMALLEST_LETTER = 250
HEIGHTS = 8


def read_density(picture):
    strength, _, paper = read_strength(picture)
    pixels = np.asarray(picture.convert("RGB")).astype(np.float32)
    light = np.where(pixels <= 10.3, pixels / 255 / 12.92, ((pixels / 255 + 0.055) / 1.055) ** 2.4)
    white = np.where(paper <= 10.3, paper / 255 / 12.92, ((paper / 255 + 0.055) / 1.055) ** 2.4)
    density = -np.log(np.maximum(light / white, 0.004))
    inked = strength > 0.6
    usual = np.median(density[inked], 0)
    # The channel that is neither too faint nor too close to black to show changes.
    channel = int(np.argmin(np.abs(usual - 1.2)))

    return strength, density[..., channel], float(usual[channel])


def find_lines(strength, density):
    """Places along the middle of each line, with their letter, direction and tone. Crossings are left out: they hold ink twice."""
    ink = ndimage.binary_opening(strength > 0.35)
    letters, count = ndimage.label(ink, np.ones((3, 3)))
    boxes = ndimage.find_objects(letters)
    depth = ndimage.distance_transform_edt(ink)
    middle = skeletonize(ink)
    joins = middle & (ndimage.convolve(middle.astype(int), np.ones((3, 3), int)) > 3)
    ends = middle & (ndimage.convolve(middle.astype(int), np.ones((3, 3), int)) == 2)
    width = np.median(depth[middle])
    clear = ndimage.distance_transform_edt(~joins) > 2 * width
    core = np.where(ink & (depth > 0.5 * width), 1.0, 0.0)
    weight = ndimage.gaussian_filter(core, 1.2)
    smooth = ndimage.gaussian_filter(core * density, 1.2) / np.maximum(weight, 1e-6)
    rows, columns = np.nonzero(middle & clear & (depth > 0.6 * width) & (depth < 1.6 * width))

    # Half the width, from the shares of ink in the pixels across the line. The edge of the ink is taken at half of its own local strength.
    local = ndimage.maximum_filter(ndimage.gaussian_filter(strength, 0.7), size=int(2 * width) | 1)
    halves = ndimage.distance_transform_edt(ndimage.zoom(ndimage.gaussian_filter(strength, 0.7) / np.maximum(local, 0.3), 3, order=1) > 0.5) / 3

    return ink, letters, boxes, middle, ends, width, smooth, rows, columns, halves


def means(values, letter):
    return (np.bincount(letter, values) / np.maximum(np.bincount(letter), 1))[letter]


def measure_pooling(picture, microns):
    strength, density, usual = read_density(picture)
    ink, letters, boxes, middle, ends, width, smooth, rows, columns, halves = find_lines(strength, density)
    areas = np.bincount(letters.ravel())
    height_px, width_px = ink.shape
    found = {"height": [], "across": [], "tone": [], "separate": []}
    tones = np.log(np.maximum(smooth[rows, columns], 0.05))
    base = np.median(tones)
    scale = np.array(halves.shape) / np.array(ink.shape)
    widest = ndimage.maximum_filter(halves, 5)
    widths = np.log(np.maximum(widest[(rows * scale[0]).astype(int), (columns * scale[1]).astype(int)], 0.3))
    good = np.zeros(len(areas), bool)
    tops, lefts, talls, wides = (np.zeros(len(areas)) for _ in range(4))

    for index, (down, right) in enumerate(boxes, 1):
        tall, wide = down.stop - down.start, right.stop - right.start
        touches = down.start == 0 or right.start == 0 or down.stop == height_px or right.stop == width_px
        good[index] = not touches and areas[index] > SMALLEST_LETTER and tall * microns > 2000
        tops[index], lefts[index], talls[index], wides[index] = down.start, right.start, tall, wide

    letter = letters[rows, columns]
    keep = good[letter]
    rows, columns, letter, tones, widths = rows[keep], columns[keep], letter[keep], tones[keep] - base, widths[keep] - np.median(widths)

    if len(rows) < 400:
        return None

    height = (rows - tops[letter]) / talls[letter]
    across = (columns - lefts[letter]) / wides[letter]
    separate = wides[letter] < 1.6 * talls[letter]

    # Direction and tone slope from a straight line fitted to the middle's places nearby, in the same letter.
    slopes = {"upright": [], "level": [], "rising": [], "falling": []}
    tone_map = np.full(ink.shape, np.nan)
    tone_map[rows, columns] = tones
    place_of = np.full(ink.shape, -1)
    place_of[rows, columns] = np.arange(len(rows))
    from_end = ndimage.distance_transform_edt(~ends)
    sides = {"level": [], "upright": []}
    level = {"arch": [], "bowl": []}
    by_direction = {name: {"tone": [], "width": []} for name in ("upright", "rising", "falling")}

    for row, column in zip(rows[::4], columns[::4]):
        window = tone_map[max(0, row - NEARBY) : row + NEARBY + 1, max(0, column - NEARBY) : column + NEARBY + 1]
        ys, xs = np.nonzero(~np.isnan(window))

        if len(ys) < NEARBY * 1.6 or len(ys) > NEARBY * 4:
            continue

        values = window[ys, xs]
        points = np.stack([xs - xs.mean(), ys - ys.mean()], 1)
        spread, axes = np.linalg.eigh(points.T @ points)

        if spread[0] > 0.03 * spread[1]:
            continue

        along = axes[:, 1]
        # Upright bits are read downwards, all others from left to right.
        angle = np.degrees(np.arctan2(along[1], along[0])) % 180
        name = "level" if min(angle, 180 - angle) < 20 else "upright" if 65 < angle < 115 else "falling" if angle < 65 else "rising"
        along = along * (np.sign(along[1]) if name == "upright" else np.sign(along[0]) or 1)
        places = points @ along

        if name in sides:
            # Downwards across level bits, to the right across upright ones.
            over = np.array([-along[1], along[0]])
            over = over * (np.sign(over[1]) if name == "level" else np.sign(over[0]))
            near, far = (
                ndimage.map_coordinates(density, [[row + sign * reach * width * over[1] for reach in (0.3, 0.45, 0.6)], [column + sign * reach * width * over[0] for reach in (0.3, 0.45, 0.6)]], order=1).mean()
                for sign in (-1, 1)
            )
            sides[name].append(float(np.log(max(far, 0.05) / max(near, 0.05))))

        if name == "level" and from_end[row, column] > 4 * width:
            where = height[place_of[row, column]]

            if where < 0.2 or where > 0.8:
                level["arch" if where < 0.2 else "bowl"].append(float(tone_map[row, column]))

        place = place_of[row, column]

        # The same heights for every direction, away from where letters turn.
        if name in by_direction and 0.3 < height[place] < 0.7:
            by_direction[name]["tone"].append(float(tones[place]))
            by_direction[name]["width"].append(float(widths[place]))

        slopes[name].append(float((places @ (values - values.mean())) / (places @ places) * 1000 / microns))

    # Free ends of lines, by which way the line leaves them.
    free = {"top": [], "bottom": [], "left": [], "right": []}

    for row, column in zip(*np.nonzero(ends)):
        if not good[letters[row, column]]:
            continue

        near = np.hypot(rows - row, columns - column)
        mine = (letter == letters[row, column]) & (near < 4 * width) & (near > 0.5 * width)

        if mine.sum() < 2 * width:
            continue

        lean = np.array([np.mean(columns[mine]) - column, np.mean(rows[mine]) - row])
        name = ("top" if lean[1] > 0 else "bottom") if abs(lean[1]) > abs(lean[0]) else ("left" if lean[0] > 0 else "right")
        free[name].append(float(np.median(tones[mine & (near < 2.5 * width)])) if (mine & (near < 2.5 * width)).any() else np.nan)

    steps = np.minimum((height * HEIGHTS).astype(int), HEIGHTS - 1)
    sideways = np.minimum((across * HEIGHTS).astype(int), HEIGHTS - 1)

    # What is left of tone once its usual change with width is taken off.
    own_tones, own_widths = tones - means(tones, letter), widths - means(widths, letter)
    at_equal_width = own_tones - own_widths * (own_tones @ own_widths) / (own_widths @ own_widths)

    def average(values, default=None):
        return float(np.nanmedian(values)) if len(values) >= 4 else default

    return {
        "usual": usual,
        "places": len(rows),
        "range": float(np.quantile(tones, 0.9) - np.quantile(tones, 0.1)),
        # Against the same letter, so that the sheets' several nibs do not count.
        "range in a letter": float(np.subtract(*np.quantile(tones - means(tones, letter), [0.9, 0.1]))),
        "width range in a letter": float(np.subtract(*np.quantile(widths - means(widths, letter), [0.9, 0.1]))),
        "by height": [average(tones[steps == step]) for step in range(HEIGHTS)],
        "width by height": [average(widths[steps == step]) for step in range(HEIGHTS)],
        "by height, equal width": [average(at_equal_width[steps == step]) for step in range(HEIGHTS)],
        "by direction": {f"{name} {part}": average(values) for name, parts in by_direction.items() for part, values in parts.items()},
        # Both measured against the same letter, so that the five nibs' widths do not count.
        "tone with width": float(np.corrcoef(*(values - means(values, letter) for values in (widths, tones)))[0, 1]),
        "by height, separate": [average(tones[separate & (steps == step)]) for step in range(HEIGHTS)],
        "left to right, separate": [average(tones[separate & (sideways == step)]) for step in range(HEIGHTS)],
        "slopes": {name: average(values) for name, values in slopes.items()},
        "sides": {name: average(values) for name, values in sides.items()},
        "level bits": {name: average(values) for name, values in level.items()},
        "ends": {name: average(values) for name, values in free.items()},
        # How much of the variation in tone the height within the letter explains, and the place from left to right.
        "explained by height": float(np.corrcoef(height, tones)[0, 1] ** 2),
        "explained by left to right": float(np.corrcoef(across[separate], tones[separate])[0, 1] ** 2) if separate.sum() > 100 else None,
    }

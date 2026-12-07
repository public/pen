"""How far drawn circles, lines and boxes stray from perfect ones. Used on real drawings (measure-shapes.py) and on ours.

Circle   long over short axis, the angle drawn beyond a full turn (minus: a gap), the jump in radius where the ends meet, and how lumpy
         the outline is in waves of 3 and more per turn, as a share of the mean radius.
Line     bow (one wave), S shape (two) and the rest, as a share of its length, and its angle from level when it is meant to be level.
Box      mean bow of its sides, how far corners are from square in degrees, and the gap between its ends, as a share of its mean side.
"""

import numpy as np


def even(points, count):
    steps = np.hypot(*np.diff(points, axis=0).T)
    along = np.concatenate([[0], np.cumsum(steps)])
    keep = np.concatenate([[True], steps > 0])
    wanted = np.linspace(0, along[-1], count)

    return np.column_stack([np.interp(wanted, along[keep], points[keep, axis]) for axis in (0, 1)]), along[-1]


def trace_outline(points):
    """The distance from the best centre at 360 angles, with the angle and offset of each point along the line."""
    line, _ = even(np.asarray(points, float), 400)
    centre = line.mean(0)

    for _ in range(20):
        offset = line - centre
        angle = np.unwrap(np.arctan2(offset[:, 1], offset[:, 0]))
        grid = np.linspace(angle[0], angle[0] + np.sign(angle[-1] - angle[0]) * 2 * np.pi, 361)[:-1]
        order = np.argsort(angle)
        radius = np.interp(np.sort(grid), angle[order], np.hypot(*offset.T)[order])
        turns = np.sort(grid)
        shift = np.array([(radius * np.cos(turns)).mean(), (radius * np.sin(turns)).mean()]) * 2
        centre = centre + shift * 0.7

    return radius, turns, angle, offset


def measure_circle(points):
    radius, _, angle, offset = trace_outline(points)
    mean = radius.mean()
    waves = np.abs(np.fft.rfft(radius / mean)) / len(radius) * 2
    turned = np.degrees(abs(angle[-1] - angle[0]))
    first, last = np.hypot(*offset[:8].T).mean(), np.hypot(*offset[-8:].T).mean()

    return {"stretch": (1 + waves[2]) / max(1 - waves[2], 0.05), "beyond": turned - 360, "jump": abs(last - first) / mean,
            "waves 3-5": float(np.hypot.reduce(waves[3:6])), "waves 6-12": float(np.hypot.reduce(waves[6:13]))}


def measure_line(points):
    line, length = even(np.asarray(points, float), 201)
    chord = line[-1] - line[0]
    reach = np.hypot(*chord)
    across = (line - line[0]) @ np.array([-chord[1], chord[0]]) / reach**2
    along = np.linspace(0, 1, len(line))
    waves = [2 * (across * np.sin(np.pi * k * along)).mean() for k in range(1, 12)]
    rest = np.sqrt(max(0, (across**2).mean() - (waves[0] ** 2 + waves[1] ** 2) / 2))
    tilt = np.degrees(np.arctan2(chord[1], chord[0]))

    return {"bow": abs(waves[0]), "s shape": abs(waves[1]), "rest": float(rest), "tilt": float((tilt + 90) % 180 - 90), "length": float(length / reach), "signed bow": float(waves[0] * np.sign(chord[0] or 1))}


def describe(name, rows):
    print(f"{name}, {len(rows)} drawings")

    for key in rows[0]:
        values = np.array([row[key] for row in rows])
        low, middle, high = np.quantile(values, [0.1, 0.5, 0.9])
        print(f"  {key:12} {low:8.3f} {middle:8.3f} {high:8.3f}")


def find_corners(line):
    """The three places to cut a box's outline so that its four pieces are closest to straight."""
    count = len(line)
    cost = np.full((count, count), np.inf)

    for first in range(count - 5):
        for last in range(first + 5, count):
            chord = line[last] - line[first]
            offset = line[first : last + 1] - line[first]
            cost[first, last] = ((offset @ np.array([-chord[1], chord[0]])) ** 2).sum() / max(chord @ chord, 1e-9)

    best, cuts = cost[0], []

    for _ in range(3):
        totals = best[:, None] + cost
        cuts.append(totals.argmin(0))
        best = totals.min(0)

    corners = [count - 1]

    for cut in reversed(cuts):
        corners.insert(0, cut[corners[0]])

    return corners[:-1]


def measure_box(points):
    """Sides leave out a tenth at each end, so that rounded corners do not count as bows."""
    line, _ = even(np.asarray(points, float), 81)
    cuts = [0, *find_corners(line), 80]
    fine, _ = even(np.asarray(points, float), 801)
    size = np.ptp(fine, axis=0).mean()
    bows, turns = [], []

    for first, last in zip(cuts, cuts[1:]):
        trim = (last - first) * 10 // 10
        side = fine[first * 10 + trim : last * 10 - trim + 1]
        bows.append(measure_line(side)["bow"])
        turns.append(np.degrees(np.arctan2(*(side[-1] - side[0])[::-1])))

    off_square = [abs((second - first + 45) % 90 - 45) for first, second in zip(turns, turns[1:])]

    return {"side bow": float(np.mean(bows)), "off square": float(np.mean(off_square)), "closing": float(np.hypot(*(fine[-1] - fine[0])) / size)}

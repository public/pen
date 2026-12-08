"""Compares simple curves from people's sketches with our pen on the same curves: how far each strays from a smooth curve, and its speed.

    uv run --no-project --with numpy python -I sketched_curves.py ../data/differsketching/DifferSketching_Dataset
DifferSketching (Xiao 2022): Surface Pro 4 and its pen, points evenly spaced in time. Non-commercial research use only.
Only strokes that bend one way are used, since there the line people meant is easiest to guess. Each figure is the median of people's medians.
"""

import collections
import json
import pathlib
import subprocess
import sys

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
# One page pixel if the screen was at its usual 200%. A guess.
MM = 0.19
RATE = 100
STROKES_EACH = 12
SIZES = ((15, 30), (30, 60), (60, 120))
LOOSENESSES = (0, 0.35, 0.8, 1)


def blur(values, sigma):
    reach = int(4 * sigma) + 1
    weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / sigma) ** 2)

    return np.convolve(np.pad(values, reach, mode="reflect", reflect_type="odd"), weights / weights.sum(), mode="valid")


def drop_rests(points, reach=1.5 * MM):
    from_start, from_end = (np.hypot(*(points[:, 1:3] - points[end, 1:3]).T) > reach for end in (0, -1))

    if not from_start.any() or not from_end.any():
        return points

    return points[max(0, from_start.argmax() - 1) : len(points) - from_end[::-1].argmax() + 1]


def smooth(points):
    """Even steps in time, smoothed over about 25 ms to hide pixel steps."""
    times = np.arange(points[0, 0], points[-1, 0], 1 / RATE)

    return np.column_stack([blur(np.interp(times, points[:, 0], points[:, column]), 2.5) for column in (1, 2)])


def by_distance(line, count=200):
    distance = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])

    return np.column_stack([np.interp(np.linspace(0, distance[-1], count), distance, line[:, axis]) for axis in (0, 1)]), distance[-1]


def fit(line, degree):
    share = np.linspace(-1, 1, len(line))

    return np.column_stack([np.polynomial.legendre.legval(share, np.polynomial.legendre.legfit(share, line[:, axis], degree)) for axis in (0, 1)])


def directions(line):
    return np.unwrap(np.arctan2(*np.diff(line, axis=0).T[::-1]))


def stray(line, degree):
    """Typical sideways distance from the best smooth curve, as a share of length."""
    line, length = by_distance(line)
    smoothed = fit(line, degree)
    along = np.gradient(smoothed, axis=0)
    along /= np.hypot(*along.T)[:, None]
    apart = line - smoothed
    sideways = apart[:, 0] * along[:, 1] - apart[:, 1] * along[:, 0]

    return np.sqrt(np.mean(sideways**2)) / length


def read(stroke):
    path = np.array(stroke["path"], float)
    seconds = (stroke["e_time"] - stroke["s_time"]) / 1000

    if stroke["draw_type"] == 1 or len(path) < 20 or seconds <= 0:
        return None

    points = drop_rests(np.column_stack([np.linspace(0, seconds, len(path)), path[:, 0] * MM, -path[:, 1] * MM]))

    if len(points) < 20 or np.ptp(points[:, 0]) < 0.25:
        return None

    line, length = by_distance(smooth(points))

    if not SIZES[0][0] <= length < SIZES[-1][1]:
        return None

    meant = fit(line, 3)
    turns = np.diff(directions(meant))
    turned = np.degrees(turns.sum())
    one_way = abs(turns.sum()) > 0.9 * np.abs(turns).sum()

    # A near-straight line may curve either way. A sharp corner is not a simple curve.
    if abs(turned) > 200 or (not one_way and np.degrees(np.abs(turns).sum()) > 15) or np.degrees(np.ptp(directions(line) - directions(meant))) > 60:
        return None

    return {"points": points, "meant": meant, "length": length, "turned": abs(turned), "seconds": np.ptp(points[:, 0])}


def measure(points):
    line = smooth(points)
    speed = np.hypot(*np.gradient(line, axis=0).T) * RATE
    travelled = np.cumsum(speed) / speed.sum()
    middle = speed[(travelled > 0.15) & (travelled < 0.85)]

    return {
        "strays from a cubic, % of length": 100 * stray(line, 3),
        "strays from a fifth-order curve, %": 100 * stray(line, 5),
        "mm/s": speed.mean(),
        "speed spread / mean, middle 70%": middle.std() / middle.mean() if len(middle) > 5 else np.nan,
        "time in first 15%": (travelled < 0.15).mean(),
        "time in last 15%": (travelled > 0.85).mean(),
    }


def as_screen(samples):
    samples = np.array(samples)
    times = np.arange(samples[0, 0], samples[-1, 0], 1 / 133)

    return drop_rests(np.column_stack([times] + [(np.interp(times, samples[:, 0], samples[:, column]) / MM).round() * MM for column in (1, 2)]))


def perform(strokes, looseness, paces):
    requests = []

    for seed, (stroke, pace) in enumerate(zip(strokes, paces)):
        steps = max(4, int(stroke["length"] / 0.8))
        points, _ = by_distance(stroke["meant"], steps)
        requests.append({"points": points.tolist(), "looseness": looseness, "seed": seed + 1, "settings": {"pace": pace}})

    answer = subprocess.run(["node", HERE / "recorded_strokes.js"], input=json.dumps(requests), capture_output=True, text=True, check=True)

    return [as_screen(samples) for samples in json.loads(answer.stdout)]


def show(title, strokes, columns):
    if len(strokes) < 50:
        return

    people = np.array([stroke["person"] for stroke in strokes])
    print(f"\n{title}: {len(set(people))} people, {len(strokes)} strokes, middle length {np.median([s['length'] for s in strokes]):.0f} mm, turning {np.median([s['turned'] for s in strokes]):.0f} degrees")
    print(" " * 38 + "".join(f"{name:>22}" for name in columns))

    for figure in next(iter(columns.values()))[0]:
        cells = []

        for rows in columns.values():
            values = np.array([row[figure] for row in rows])
            each = [np.nanmedian(values[people == person]) for person in sorted(set(people))]
            low, middle, high = np.nanquantile(each, [0.25, 0.5, 0.75])
            cells.append(f"{middle:8.3f} ({low:.2f}-{high:.2f})".rjust(22))

        print(f"  {figure:36}" + "".join(cells))


def main(folder):
    random = np.random.default_rng(1)
    found = collections.defaultdict(list)

    for path in sorted(folder.glob("*/original_json/*.json")):
        person = path.name.split("_")[0]

        for stroke in json.loads(path.read_text())["strokes"]:
            usable = read(stroke)

            if usable:
                size = next(size for size in SIZES if size[0] <= usable["length"] < size[1])
                found[person, size].append({**usable, "person": person, "size": size})

    print(f"{sum(map(len, found.values()))} usable strokes")
    strokes = []

    for rows in found.values():
        strokes += [rows[index] for index in random.permutation(len(rows))[:STROKES_EACH]]

    columns = {"people": [measure(stroke["points"]) for stroke in strokes]}

    # Our usual pace first, then as long as each person took.
    columns["ours 0.35, own pace"] = [measure(points) for points in perform(strokes, 0.35, [1] * len(strokes))]
    paces = np.ones(len(strokes))

    for _ in range(3):
        drawn = perform(strokes, 0, paces.tolist())
        paces = np.clip(paces * [np.ptp(ours[:, 0]) / stroke["seconds"] for ours, stroke in zip(drawn, strokes)], 0.1, 6)

    for looseness in LOOSENESSES:
        columns[f"ours {looseness}"] = [measure(points) for points in perform(strokes, looseness, paces.tolist())]

    for group, letter in (("Novices", "N"), ("Professionals", "P")):
        for size in SIZES:
            chosen = [index for index, stroke in enumerate(strokes) if stroke["person"][0] == letter and stroke["size"] == size]
            show(f"{group}, {size[0]} to {size[1]} mm", [strokes[index] for index in chosen], {name: [rows[index] for index in chosen] for name, rows in columns.items()})


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))

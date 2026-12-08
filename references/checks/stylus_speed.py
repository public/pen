"""Compares how much speed varies in people's stylus gestures with our pen on the same curves, at the same average speed.

    uv run --no-project --with numpy python stylus_speed.py ../data/stylus-gestures/dollar/xml_logs
$1 gestures (Wobbrock, Wilson and Li 2007): 10 people and a pilot. Each figure is the median of each person's median.
"""

import json
import pathlib
import subprocess
import sys
import xml.etree.ElementTree as ElementTree

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
MM = 0.238
RATE = 100
# Other drawing settings to try, as JSON, after the folder.
CHANGES = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
FLUENCIES = (0.42, 0.6)
SMOOTH = ("circle", "left_curly_brace", "right_curly_brace", "question_mark", "pigtail")
CORNERED = ("rectangle", "triangle", "star", "arrow", "caret", "v", "x", "delete_mark", "left_sq_bracket", "right_sq_bracket", "check")


def blur(values, sigma):
    reach = int(4 * sigma) + 1
    weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / sigma) ** 2)

    return np.convolve(np.pad(values, reach, mode="reflect", reflect_type="odd"), weights / weights.sum(), mode="valid")


def drop_rests(points, reach=1.5 * MM):
    """Their screen reported nothing while the pen stood still, so waiting within a pixel or so of either end is left out for both."""
    from_start, from_end = (np.hypot(*(points[:, 1:3] - points[end, 1:3]).T) > reach for end in (0, -1))

    if not from_start.any() or not from_end.any():
        return points

    return points[max(0, from_start.argmax() - 1) : len(points) - from_end[::-1].argmax() + 1]


def read(path):
    points = np.array([[float(point.get("T")) / 1000, float(point.get("X")) * MM, -float(point.get("Y")) * MM] for point in ElementTree.parse(path).getroot().iter("Point")])
    points = points[np.concatenate([[True], np.diff(points[:, 0]) > 0])]

    points = drop_rests(points)

    return points if len(points) > 20 and np.diff(points[:, 0]).max() < 0.1 else None


def measure(points):
    """Only the middle 70% of the distance counts, so landing and lifting do not. Positions are smoothed over about 25 ms, to hide pixel steps."""
    times = np.arange(points[0, 0], points[-1, 0], 1 / RATE)

    if len(times) < 45:
        return None

    x, y = (blur(np.interp(times, points[:, 0], points[:, column]), 2.5) for column in (1, 2))
    speed = np.hypot(np.gradient(x), np.gradient(y)) * RATE
    travelled = np.cumsum(speed) / speed.sum()
    starting, ending = (travelled < 0.15).mean(), (travelled > 0.85).mean()
    speed = speed[(travelled > 0.15) & (travelled < 0.85)]

    if len(speed) < 20:
        return None

    slow, fast = np.quantile(speed, [0.1, 0.9])

    return {"mm/s": speed.mean(), "spread / mean": speed.std() / speed.mean(), "slowest tenth / mean": slow / speed.mean(), "fastest tenth / mean": fast / speed.mean(),
            "time in first 15%": starting, "time in last 15%": ending}


def perform(strokes, paces, fluency):
    requests = []

    for seed, (stroke, pace) in enumerate(zip(strokes, paces)):
        x, y = blur(stroke[:, 1], 1.2), blur(stroke[:, 2], 1.2)
        points = [[x[0], y[0]]]

        for point in zip(x, y):
            if np.hypot(point[0] - points[-1][0], point[1] - points[-1][1]) > 0.8:
                points.append(list(point))

        requests.append({"points": points, "looseness": 0, "seed": seed + 1, "settings": {"pace": pace, "drawingFluency": fluency, **CHANGES}})

    answer = subprocess.run(["node", HERE / "recorded_strokes.js"], input=json.dumps(requests), capture_output=True, text=True, check=True)

    return [drop_rests(np.array(samples)) for samples in json.loads(answer.stdout)]


def as_screen(samples, times):
    """Reads our pen at their screen's uneven moments, to the nearest pixel."""
    share = (times - times[0]) / (times[-1] - times[0])
    moments = samples[0, 0] + share * np.ptp(samples[:, 0])

    return np.column_stack([moments] + [(np.interp(moments, samples[:, 0], samples[:, column]) / MM).round() * MM for column in (1, 2)])


def main(folder):
    for group, names in (("smooth", SMOOTH), ("cornered", CORNERED)):
        for pace in ("slow", "medium", "fast"):
            columns = {"people": [], **{f"ours {fluency}": [] for fluency in FLUENCIES}}

            for subject in sorted(folder.iterdir()):
                strokes = [read(path) for name in names for path in sorted((subject / pace).glob(f"{name}0[1-4].xml"))]
                strokes = [stroke for stroke in strokes if stroke is not None and measure(stroke)]

                if len(strokes) < 6:
                    continue

                columns["people"].append([list(measure(stroke).values()) for stroke in strokes])

                for fluency in FLUENCIES:
                    paces = np.ones(len(strokes))

                    for _ in range(3):
                        drawn = perform(strokes, paces.tolist(), fluency)
                        paces = np.clip(paces * [np.ptp(ours[:, 0]) / np.ptp(stroke[:, 0]) for ours, stroke in zip(drawn, strokes)], 0.1, 6)

                    rows = [measure(as_screen(ours, stroke[:, 0])) for ours, stroke in zip(drawn, strokes)]
                    columns[f"ours {fluency}"].append([list(row.values()) for row in rows if row])

            people = len(columns["people"])
            print(f"\n{group}, {pace}: {people} people, {sum(map(len, columns['people']))} strokes")

            if people < 3:
                continue

            medians = {name: np.array([np.median(rows, axis=0) for rows in values]) for name, values in columns.items()}

            for index, figure in enumerate(("mm/s", "spread / mean", "slowest tenth / mean", "fastest tenth / mean", "time in first 15%", "time in last 15%")):
                low, high = np.quantile(medians["people"][:, index], [0.25, 0.75])
                print(f"  {figure:22}{np.median(medians['people'][:, index]):8.2f} ({low:.2f}-{high:.2f})" + "".join(f"{name:>12}{np.median(values[:, index]):7.2f}" for name, values in medians.items() if name != "people"))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))

"""Do better Quick, Draw! drawings have smaller errors? Compares all recognised single-stroke shapes with those that pass PenGPT's two
simple filters, and the slowest quarter with the fastest.

    uv run --no-project --with numpy python measure-filtered-shapes.py <folder with circle, line and square .ndjson, raw files>
Prints the middle drawing, with the 25% and 75% points in brackets.
"""

import json
import pathlib
import sys

import numpy as np
from shape_errors import measure_box, measure_circle, measure_line

SHAPES = {
    "circle": (measure_circle, ["stretch", "beyond", "jump", "waves 3-5", "waves 6-12"]),
    "line": (measure_line, ["bow", "s shape", "rest"]),
    "square": (measure_box, ["side bow", "off square", "closing"]),
}


def read_recognised(path):
    drawings = []

    for row in path.read_text().splitlines():
        try:
            drawing = json.loads(row)
        except ValueError:
            # The files are the first part of larger ones, so the last row is cut off.
            continue

        if drawing["recognized"]:
            drawings.append([np.array(stroke, float) for stroke in drawing["drawing"]])

    return drawings


def ink_length(strokes):
    return sum(np.hypot(*np.diff(stroke[:2], axis=1)).sum() for stroke in strokes)


def is_big_enough(name, points):
    width, height = np.ptp(points, axis=0)

    if name == "circle":
        return max(width, height) >= 120 and len(points) >= 30

    if name == "line":
        return np.hypot(*(points[-1] - points[0])) >= 200

    return max(width, height) >= 120 and min(width, height) >= 0.5 * max(width, height)


def is_the_shape(name, errors):
    if name == "circle":
        return -60 < errors["beyond"] < 120 and errors["stretch"] < 2

    if name == "line":
        return errors["length"] < 1.15 and abs(errors["tilt"]) < 15

    return errors["closing"] < 0.5 and errors["off square"] < 30


def show(label, rows, keys):
    parts = []

    for key in keys:
        low, middle, high = np.quantile([row[key] for row in rows], [0.25, 0.5, 0.75])
        parts.append(f"{key} {middle:.3f} ({low:.3f} to {high:.3f})")

    print(f"  {label}, {len(rows)}: " + ", ".join(parts))


def main():
    folder = pathlib.Path(sys.argv[1])

    for name, (measure, keys) in SHAPES.items():
        drawings = read_recognised(folder / f"{name}.ndjson")
        least_ink, most_ink = np.quantile([ink_length(strokes) for strokes in drawings], [0.5, 0.98])
        fewest, most = np.quantile([len(strokes) for strokes in drawings], [0.25, 0.99])
        rows = []
        failed = 0

        for strokes in drawings:
            if len(strokes) != 1:
                continue

            x, y, time = strokes[0]
            points = np.column_stack([x, -y])

            if len(x) < 12 or time[-1] <= time[0] or not is_big_enough(name, points):
                continue

            try:
                errors = measure(points)
            except (ValueError, IndexError, np.linalg.LinAlgError):
                failed += 1
                continue

            if is_the_shape(name, errors):
                ink = ink_length(strokes)
                errors["speed"] = ink / np.ptp(points, axis=0).max() / (time[-1] - time[0]) * 1000
                errors["passes"] = least_ink <= ink <= most_ink and fewest <= 1 <= most
                rows.append(errors)

        slow, fast = np.quantile([row["speed"] for row in rows], [0.25, 0.75])
        print(f"\n{name}: {len(drawings)} recognised, {failed} could not be measured")
        show("all", rows, keys)
        show("pass the filters", [row for row in rows if row["passes"]], keys)
        show("slowest quarter", [row for row in rows if row["speed"] <= slow], keys)
        show("fastest quarter", [row for row in rows if row["speed"] >= fast], keys)


main()

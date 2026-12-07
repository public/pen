"""Measures circles and lines drawn by people in Quick, Draw! (Google, CC BY 4.0): mouse, trackpad or finger, drawn in a hurry.

    uv run --no-project --with numpy python measure-shapes.py <folder with circle.ndjson and line.ndjson, raw files>
Prints the 10%, 50% and 90% points over drawings. Faster and slower halves are shown apart, by average speed over size.
"""

import json
import pathlib
import sys

import numpy as np
from shape_errors import describe, measure_circle, measure_line


def read_single_strokes(path):
    for row in path.read_text().splitlines():
        drawing = json.loads(row)

        if drawing["recognized"] and len(drawing["drawing"]) == 1:
            x, y, time = (np.array(values, float) for values in drawing["drawing"][0])

            # The screen's y points down.
            if len(x) >= 12 and time[-1] > time[0]:
                yield np.column_stack([x, -y]), (time[-1] - time[0]) / 1000


def show_halves(name, rows, speeds):
    middle = np.median(speeds)
    describe(f"{name}, slower half (about {np.median([s for s in speeds if s <= middle]):.1f} sizes a second)", [r for r, s in zip(rows, speeds) if s <= middle])
    describe(f"{name}, faster half (about {np.median([s for s in speeds if s > middle]):.1f})", [r for r, s in zip(rows, speeds) if s > middle])


def main():
    folder = pathlib.Path(sys.argv[1])
    rows, speeds = [], []

    for points, seconds in read_single_strokes(folder / "circle.ndjson"):
        size = np.ptp(points, axis=0).max()

        if size < 120 or len(points) < 30:
            continue

        measured = measure_circle(points)

        if -60 < measured["beyond"] < 120 and measured["stretch"] < 2:
            rows.append(measured)
            speeds.append(np.hypot(*np.diff(points, axis=0).T).sum() / size / seconds)

    show_halves("Circles", rows, speeds)
    rows, speeds = [], []

    for points, seconds in read_single_strokes(folder / "line.ndjson"):
        reach = np.hypot(*(points[-1] - points[0]))

        if reach < 200:
            continue

        measured = measure_line(points)

        if measured["length"] < 1.15 and abs(measured["tilt"]) < 15:
            rows.append(measured)
            speeds.append(1 / seconds)

    show_halves("Level lines", rows, speeds)


main()

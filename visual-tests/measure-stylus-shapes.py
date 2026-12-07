"""Measures circles, boxes and lines people drew with a stylus, and ours at the same size, sampled as their screens did.

    uv run --no-project --with numpy python measure-stylus-shapes.py ../references/data/stylus-gestures
Circles and boxes: $1 gestures (Wobbrock, Wilson and Li 2007), 10 people and a pilot. Lines: MMG (Anthony and Wobbrock 2012), 10 people with a
stylus and 10 with a finger. Each figure is the median of each person's median, so people count equally, with the range of the middle half.
"""

import pathlib
import sys
import xml.etree.ElementTree as ElementTree

import numpy as np
from marks import box, ellipse, line, perform
from shape_errors import measure_box, measure_circle, measure_line

# From the screens' sizes: a 2.25 x 3 inch Pocket PC of 240 x 320, and a 13.3 inch tablet PC of 1280 x 800.
DOLLAR_MM, MMG_MM = 0.238, 0.224
PACES = ("slow", "medium", "fast")
LOOSENESS = (0.3, 0.5, 0.8, 1)


def read(path):
    root = ElementTree.parse(path).getroot()
    strokes = list(root.iter("Stroke")) or [root]

    if len(strokes) != 1:
        return None

    points = np.array([[float(point.get("X")), -float(point.get("Y")), float(point.get("T"))] for point in strokes[0].iter("Point")])

    return points if len(points) >= 12 else None


def measure(kind, points, mm):
    """Returns nothing for drawings that are not the shape at all."""
    outline = points[:, :2] * mm
    size = np.ptp(outline, axis=0)
    length = np.hypot(*np.diff(outline, axis=0).T).sum()

    if kind == "circle":
        figures = measure_circle(outline)
        usable = -90 < figures["beyond"] < 150 and figures["stretch"] < 2.5
        figures["absolute beyond"] = abs(figures["beyond"])
        figures["closing mm"] = float(np.hypot(*(outline[-1] - outline[0])))
    elif kind == "rectangle":
        figures = measure_box(outline)
        usable = figures["off square"] < 25
        figures["closing mm"] = figures["closing"] * size.mean()
    else:
        figures = measure_line(outline)
        usable = figures["length"] < 1.15 and size.max() > 15
        figures["bow mm"] = figures["bow"] * size.max()
        figures = {name: figures[name] for name in ("bow", "bow mm", "s shape", "rest")}

    return {"size mm": float(size.max()), "width / height": float(size[0] / max(size[1], 0.1)), "mm/s": length / max(np.ptp(points[:, 2]), 1) * 1000} | figures if usable else None


def by_person(people):
    rows = [{name: np.median([row[name] for row in rows]) for name in rows[0]} for rows in people if len(rows) >= 4]

    return {name: np.quantile([row[name] for row in rows], [0.5, 0.25, 0.75]) for name in rows[0]}


def sample(strokes, mm):
    """Our pen moves 500 times a second. Their screens reported about every 12 ms, to the nearest pixel."""
    points = np.vstack(strokes)[::6]

    return np.column_stack([(points / mm).round(), np.arange(len(points)) * 12.0])


def show(title, columns):
    print(f"\n{title}\n{'':18}" + "".join(f"{name:>24}" for name in columns))

    for name in next(iter(columns.values())):
        print(f"{name:18}" + "".join(f"{values[name][0]:9.3f} ({values[name][1]:.3f}-{values[name][2]:.3f})".rjust(24) for values in columns.values()))


def compare(kind, folders, mm, shape_of):
    columns = {}

    for pace, people in folders.items():
        measured, refused = [], 0

        for paths in people:
            drawings = [points for points in map(read, paths) if points is not None]
            rows = [measure(kind, points, mm) for points in drawings]
            refused += len(paths) - sum(row is not None for row in rows)
            measured.append([row for row in rows if row])

        columns[pace] = by_person(measured)
        print(f"{kind}, {pace}: {len(people)} people, {sum(map(len, measured))} drawings used, {refused} left out")

    show(f"People, {kind}", columns)
    shape = shape_of(next(iter(columns.values())))
    ours = {}

    for looseness in LOOSENESS:
        drawn = perform([{"shape": shape, "looseness": looseness, "seed": seed} for seed in range(1, 201)])
        rows = [measure(kind, sample(strokes, mm), mm) for strokes in drawn]
        rows = [row for row in rows if row]
        ours[f"looseness {looseness}"] = {name: np.quantile([row[name] for row in rows], [0.5, 0.25, 0.75]) for name in rows[0]}

    show(f"Ours, {kind}, middle half of drawings", ours)


def main(folder):
    dollar, mmg = folder / "dollar" / "xml_logs", folder / "mmg"
    subjects = sorted(dollar.iterdir())

    for kind in ("circle", "rectangle"):
        folders = {pace: [sorted((subject / pace).glob(f"{kind}*.xml")) for subject in subjects] for pace in PACES}
        compare(kind, folders, DOLLAR_MM, lambda found, kind=kind: shape_like(kind, found))

    folders = {}

    for device in ("stylus", "finger"):
        for pace in PACES:
            folders[f"{device} {pace}"] = [sorted(person.glob("*-line-*.xml")) for person in sorted(mmg.glob(f"*-{device}-{pace.upper()}"))]

    compare("line", folders, MMG_MM, lambda found: line((0, 0), (found["size mm"][0], 0)))


def shape_like(kind, found):
    size, proportion = found["size mm"][0], found["width / height"][0]

    return ellipse(size, size) if kind == "circle" else box(size, size / proportion)


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))

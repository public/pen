"""How straight are straight edges in people's sketches, against our pen on a straight line? Here the line people meant is known.

    uv run --no-project --with numpy python sketched_edges.py ../data/differsketching/DifferSketching_Dataset
Edges are strokes 30 to 120 mm long, from objects with flat sides, that end up within 4% of straight. That leaves out the worst bows,
so compare the wobbles and not the bow. Wobble is the sideways distance left after a bow and an S are taken away, split by wavelength.
"""

import collections
import json
import pathlib
import sys

import numpy as np
from sketched_curves import MM, by_distance, drop_rests, perform, smooth

FLAT_SIDED = ("Primitive", "Chair", "Industrial_Component")
BANDS = ((3, 6), (6, 12), (12, 25), (25, 60))
EDGES_EACH = 25
STEP_MM = 0.25


def read_edge(stroke):
    path = np.array(stroke["path"], float)
    seconds = (stroke["e_time"] - stroke["s_time"]) / 1000

    if stroke["draw_type"] == 1 or len(path) < 20 or seconds <= 0.15:
        return None

    points = drop_rests(np.column_stack([np.linspace(0, seconds, len(path)), path[:, 0] * MM, -path[:, 1] * MM]))

    if len(points) < 20 or np.ptp(points[:, 0]) < 0.2:
        return None

    reach = np.hypot(*(points[-1, 1:3] - points[0, 1:3]))

    if not 30 <= reach < 120:
        return None

    line, length = by_distance(smooth(points))

    if length > 1.02 * reach or np.ptp(sideways(line)) > 0.04 * reach:
        return None

    meant = np.linspace(points[0, 1:3], points[-1, 1:3], 200)

    return {"points": points, "meant": meant, "length": length, "seconds": np.ptp(points[:, 0])}


def sideways(line):
    along = (line[-1] - line[0]) / np.hypot(*(line[-1] - line[0]))

    return (line - line[0]) @ np.array([-along[1], along[0]])


def measure(points):
    line = smooth(points)
    _, length = by_distance(line)
    line, _ = by_distance(line, int(length / STEP_MM))
    off = sideways(line)
    share = np.linspace(-1, 1, len(off))
    shape = np.polynomial.legendre.legfit(share, off, 3)
    rest = off - np.polynomial.legendre.legval(share, shape)
    figures = {"bow, % of length": 150 * abs(shape[2]) / length, "S, % of length": 100 * abs(shape[3]) / length, "wobble, mm": rest.std()}
    window = np.hanning(len(rest))
    power = 2 * np.abs(np.fft.rfft(rest * window)) ** 2 / (len(rest) * (window**2).sum())
    frequencies = np.fft.rfftfreq(len(rest), STEP_MM)

    for short, long in BANDS:
        figures[f"wobble {short} to {long} mm long"] = np.sqrt(power[(frequencies > 1 / long) & (frequencies <= 1 / short)].sum())

    times = np.arange(len(smooth(points))) / 100
    speed = np.hypot(*np.gradient(smooth(points), axis=0).T) * 100
    travelled = np.cumsum(speed) / speed.sum()
    figures["mm/s"] = length / times[-1]
    figures["time in last 15%"] = (travelled > 0.85).mean()

    return figures


def main(folder):
    random = np.random.default_rng(1)
    found = collections.defaultdict(list)

    for group in FLAT_SIDED:
        for path in sorted((folder / group / "original_json").glob("*.json")):
            person = path.name.split("_")[0]
            found[person] += [edge for edge in map(read_edge, json.loads(path.read_text())["strokes"]) if edge]

    edges = []

    for person, rows in found.items():
        if len(rows) >= 8:
            edges += [{**rows[index], "person": person} for index in random.permutation(len(rows))[:EDGES_EACH]]

    paces = np.ones(len(edges))

    for _ in range(3):
        drawn = perform(edges, 0, paces.tolist())
        paces = np.clip(paces * [np.ptp(ours[:, 0]) / edge["seconds"] for ours, edge in zip(drawn, edges)], 0.1, 6)

    columns = {"people": [measure(edge["points"]) for edge in edges]}

    for looseness in (0, 0.35, 1):
        columns[f"ours {looseness}"] = [measure(points) for points in perform(edges, looseness, paces.tolist())]

    people = np.array([edge["person"] for edge in edges])

    quick = np.array([edge["length"] / edge["seconds"] for edge in edges])
    groups = {"Novices": np.char.startswith(people, "N"), "Professionals": np.char.startswith(people, "P"),
              "Slowest third": quick <= np.quantile(quick, 1 / 3), "Fastest third": quick >= np.quantile(quick, 2 / 3)}

    # Pen screens can add waves to slow slanted lines, so those are shown apart.
    reach = np.array([np.abs(edge["meant"][-1] - edge["meant"][0]) for edge in edges])
    slant = np.degrees(np.arctan2(reach.min(axis=1), reach.max(axis=1)))
    groups |= {"Within 5 degrees of level or upright": slant < 5, "Slanted 20 degrees or more": slant > 20}

    for title, chosen in groups.items():
        names = sorted(set(people[chosen]))
        print(f"\n{title}: {len(names)} people, {chosen.sum()} edges, middle length {np.median([edge['length'] for edge, keep in zip(edges, chosen) if keep]):.0f} mm")
        print(" " * 28 + "".join(f"{name:>24}" for name in columns))

        for figure in columns["people"][0]:
            cells = []

            for rows in columns.values():
                values = np.array([row[figure] for row in rows])
                low, middle, high = np.quantile([np.median(values[chosen & (people == name)]) for name in names], [0.25, 0.5, 0.75])
                cells.append(f"{middle:.3f} ({low:.3f}-{high:.3f})".rjust(24))

            print(f"  {figure:26}" + "".join(cells))


main(pathlib.Path(sys.argv[1]))

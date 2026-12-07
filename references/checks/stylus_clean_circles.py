"""Speed along circles: people's $1 circles against our pen on a perfect 24 mm circle, taking as long as theirs.

    uv run --no-project --with numpy python stylus_clean_circles.py ../data/stylus-gestures/dollar/xml_logs
A perfect circle has no bends to slow down for, so any pulsing is the pen's own.
"""

import pathlib
import sys

import numpy as np
from stylus_speed import as_screen, measure, perform, read

angles = np.radians(110) + np.linspace(0, 2 * np.pi, 97)
CIRCLE = np.column_stack([np.linspace(0, 1, 97), 12 * np.cos(angles), 12 * np.sin(angles)])


def draw_circles(seconds, fluency):
    paces = np.ones(40)

    for _ in range(4):
        drawn = perform([CIRCLE] * 40, paces.tolist(), fluency)
        paces = np.clip(paces * [np.ptp(ours[:, 0]) / seconds for ours in drawn], 0.1, 6)

    return [list(measured.values()) for ours in drawn if (measured := measure(as_screen(ours, np.arange(0, seconds, 0.012))))]


def main(folder):
    print(f"{'':30}    mm/s  spread  slowest and fastest tenth (all over the mean), share of time in the first and last 15%")

    for pace in ("slow", "medium", "fast"):
        people = [[stroke for path in sorted((subject / pace).glob("circle*.xml")) if (stroke := read(path)) is not None] for subject in sorted(folder.iterdir())]
        rows = [[list(measured.values()) for stroke in strokes if (measured := measure(stroke))] for strokes in people]
        medians = np.array([np.median(person, axis=0) for person in rows if len(person) >= 4])
        seconds = float(np.median([np.ptp(stroke[:, 0]) for strokes in people for stroke in strokes]))

        print(f"{f'{pace}, {seconds:.2f} s, {len(medians)} people':30}", np.median(medians, axis=0).round(2), "spread, middle half", np.quantile(medians[:, 1], [0.25, 0.75]).round(2))

        for fluency in (0.42, 0.65):
            print(f"{f'  ours, fluency {fluency}':30}", np.median(draw_circles(seconds, fluency), axis=0).round(2))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))

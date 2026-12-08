"""Measures our circles, boxes and lines at several sizes and fluencies, sampled as a stylus screen would.

    uv run --no-project --with numpy python measure-shape-sizes.py [looseness] [fluency ...]
People's closing gaps grow slowly with size: 1.8, 2.2 and 2.6 mm for shapes 15, 30 and 45 mm across (Tu 2012, pen and finger together).
"""

import importlib
import sys

import numpy as np
from marks import box, ellipse, line, perform

stylus = importlib.import_module("measure-stylus-shapes")

SIZES = (8, 15, 24, 30, 45, 90)
FIGURES = {
    "circle": ("stretch", "waves 3-5", "closing mm", "beyond", "absolute beyond"),
    "rectangle": ("off square", "side bow", "closing mm"),
    "line": ("bow", "bow mm", "s shape"),
}


def measure_size(kind, size, looseness, fluency):
    shape = {"circle": lambda: ellipse(size, size), "rectangle": lambda: box(size, size * 0.7), "line": lambda: line((0, 0), (size, 0))}[kind]()
    drawn = perform([{"shape": shape, "looseness": looseness, "fluency": fluency, "seed": seed} for seed in range(1, 201)])
    rows = [row for strokes in drawn if (row := stylus.measure(kind, stylus.sample(strokes, stylus.DOLLAR_MM), stylus.DOLLAR_MM))]

    return [np.quantile([row[name] for row in rows], [0.5, 0.25, 0.75]) for name in FIGURES[kind]], len(rows)


looseness = float(sys.argv[1]) if len(sys.argv) > 1 else 0.8

for fluency in map(float, sys.argv[2:] or ["0.42"]):
    for kind, names in FIGURES.items():
        print(f"\n{kind}, looseness {looseness}, fluency {fluency}\n{'mm':>6}" + "".join(f"{name:>24}" for name in names))

        for size in SIZES:
            if kind == "line" and size <= 15:
                continue

            figures, used = measure_size(kind, size, looseness, fluency)
            print(f"{size:6}" + "".join(f"{middle:9.3f} ({low:.3f}-{high:.3f})".rjust(24) for middle, low, high in figures) + f"  {used} drawn")

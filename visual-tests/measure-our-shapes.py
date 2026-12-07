"""Measures our circles and lines as measure-shapes.py does for people's.

    uv run --no-project --with numpy python measure-our-shapes.py 0 0.5 1
"""

import sys

from marks import SHAPES, perform
from shape_errors import describe, measure_circle, measure_line

for looseness in map(float, sys.argv[1:]):
    for name, measure in (("circle", measure_circle), ("underline", measure_line)):
        drawn = perform([{"shape": SHAPES[name], "looseness": looseness, "seed": seed} for seed in range(1, 201)])
        describe(f"{name} at looseness {looseness}", [measure(strokes[0]) for strokes in drawn])

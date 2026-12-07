"""2D copy of the film rules, to choose how surface tension should shape the film before changing the shader.

A shape field is relaxed inside the outline: the height a film would settle to there, arched over distances below
ROUNDING and flat beyond it. Liquid then flows from where film / shape is high to where it is low, at a set mm2/s.
Usage: uv run --with numpy python film_shape.py
"""

import numpy as np

LEVELS = {"low": (148 / 1024, 2), "medium": (148 / 1536, 4), "high": (148 / 2304, 6), "ultra": (148 / 3072, 8)}


def smooth(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def line_coverage(x, y, cell, width, angle):
    across = np.abs(y * np.cos(angle) - x * np.sin(angle))
    return np.clip((width / 2 - across) / cell + 0.5, 0, 1)


def blob_coverage(x, y, cell):
    """A thin line widening, with a pool at one end."""
    half = 0.15 + 0.15 * smooth(-3, 3, x)
    line = np.clip((half - np.abs(y)) / cell + 0.5, 0, 1) * (np.abs(x) < 4)
    pool = np.clip((0.7 - np.hypot(x - 4, y)) / cell + 0.5, 0, 1)
    return np.maximum(line, pool)


def run(coverage, cell, steps, rounding=0.2, spread=0.25, edge=0.5, mixing=0.01, absorption=0.1025, drying=7.0, seconds=14.0, full=0.7625, passes=1):
    dt = 1 / (60 * steps)
    film = full * coverage
    dye = film.copy()
    paper = np.zeros_like(film)
    damp = np.zeros_like(film)
    wet = coverage.copy()
    inked = coverage.copy()
    shape = np.zeros_like(film)
    snapshots = []

    def neighbours(field):
        padded = np.pad(field, 1)
        return padded[1:-1, 2:], padded[1:-1, :-2], padded[2:, 1:-1], padded[:-2, 1:-1]

    for step in range(int(seconds / dt)):
        for _ in range(passes):
            around = neighbours(shape)
            sides = [np.minimum(wet, other) for other in neighbours(wet)]
            # Cells the outline cuts through hold the part of the shape nearest its edge, so they sit lower.
            shape = wet * (sum(around) + cell**2) / (4 + (cell / rounding) ** 2)

        ratio = np.where(shape > 1e-9, film / np.maximum(shape, 1e-9), 0)
        strength = dye / np.maximum(film, 1e-6)
        change = np.zeros_like(film)
        carried = np.zeros_like(film)
        outside = np.zeros_like(film)

        for other_ratio, other_shape, other_strength, other_film, other_wet in zip(
            neighbours(ratio), neighbours(shape), neighbours(strength), neighbours(film), neighbours(wet)
        ):
            flow = min(0.24, spread * dt / cell**2) * np.minimum(shape, other_shape) * (other_ratio - ratio)
            change += flow
            carried += np.where(flow > 0, flow * other_strength, flow * strength)
            carried += min(0.2, mixing * dt / cell**2) * np.minimum(film, other_film) * (other_strength - strength)
            outside += np.where(other_film < film, 1 - np.minimum(wet, other_wet), 0)

        film = np.maximum(film + change, 0)
        dye = np.maximum(dye + carried, 0)
        soaked = np.minimum(film, absorption * 0.75 * np.maximum(0, inked - damp) * dt)
        share = soaked / np.maximum(film, 1e-9)
        film -= soaked
        damp += 0.9 * soaked
        paper += dye * share
        dye -= dye * share
        # Edges dry faster by a set amount per mm of outline, whatever the cell size.
        film = np.maximum(0, film - wet * (1 + edge * 0.1 / cell * np.minimum(outside, 1)) / drying * dt)
        settled = dye * np.clip((1 - smooth(0, 0.06, film / np.maximum(wet, 0.04))) * 7 * dt, 0, 1)
        dye -= settled
        paper += settled
        damp = np.maximum(0, damp - 0.8 / drying * np.where(film > 0.002, 0.15, 1) * dt)

        if step in (int(0.5 / dt), int(2 / dt)):
            snapshots.append(film.copy())

    return paper + dye, snapshots


def grid(cell, half_x, half_y):
    x = np.arange(-half_x, half_x, cell) + cell / 2
    y = np.arange(-half_y, half_y, cell) + cell / 2
    return np.meshgrid(x, y)


def across_line(cell, steps, width=0.45, bands=10, **options):
    angle = 0.15
    x, y = grid(cell, 3, 0.45 + width)
    found, films = run(line_coverage(x, y, cell, width, angle), cell, steps, **options)
    distance = np.abs(y * np.cos(angle) - x * np.sin(angle))
    keep = np.abs(x) < 2

    def band(field):
        return [field[keep & (distance >= 0.05 * i) & (distance < 0.05 * (i + 1))].mean() for i in range(bands)]

    return band(found), band(films[0])


def along_blob(cell, steps, **options):
    """Dye per mm of stroke, at places along it, as a share of what was put down there."""
    x, y = grid(cell, 5.2, 1.2)
    start = blob_coverage(x, y, cell)
    found, _ = run(start, cell, steps, **options)
    places = [-4, -2.5, -1, 0.5, 2, 3.2, 5]
    return [found[(x > a) & (x < b)].sum() / (0.7625 * start[(x > a) & (x < b)].sum()) for a, b in zip(places, places[1:])]


if __name__ == "__main__":
    for paper, absorption in (("default", 0.138), ("smooth", 0.0305)):
        for options in ({}, {"rounding": 0.035}, {"rounding": 1.0}, {"edge": 0}, {"edge": 1}):
            print(paper, options)
            for level, (cell, steps) in LEVELS.items():
                dye, film = across_line(cell, steps, absorption=absorption, **options)
                print(f"  {level:7}", *[f"{value:.2f}" for value in dye[:7]], "  film at 0.5 s", *[f"{value:.2f}" for value in film[:6]])
    print("along a widening line into a pool, dye kept in place")
    for spread in (0.25,):
        for level, (cell, steps) in LEVELS.items():
            print(f"  {level:7}", *[f"{value:.2f}" for value in along_blob(cell, steps, absorption=0.0305, spread=spread)])

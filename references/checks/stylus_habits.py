"""How much of each drawing error is a person's habit, and how much changes from one drawing to the next.

    uv run --no-project --with numpy python stylus_habits.py ../data/stylus-gestures
Habit        the part of the variation that comes from differences between people, with chance taken out (one-way intraclass correlation),
             with the middle 80% when people are drawn again at random.
Other paces  how well each person's mean error at one pace predicts theirs at another (correlation, mean of the three pairs).
Circle waves keep their direction on the page, so a person only scores for flattening circles the same way round.
"""

import importlib
import pathlib
import sys

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "visual-tests"))

from shape_errors import even, find_corners, measure_line, trace_outline

stylus_shapes = importlib.import_module("measure-stylus-shapes")


def circle_errors(points):
    figures = stylus_shapes.measure("circle", points, stylus_shapes.DOLLAR_MM)

    if not figures:
        return None

    radius, turns, _, _ = trace_outline(points[:, :2])
    waves = [2 * (radius / radius.mean() * np.exp(-1j * k * turns)).mean() for k in range(6)]

    return {"degrees past the start": figures["beyond"], "oval": waves[2], "oval, leaning only": -waves[2].imag, "3 waves": waves[3],
            "4 waves": waves[4], "5 waves": waves[5]}


def box_errors(points):
    if not stylus_shapes.measure("rectangle", points, stylus_shapes.DOLLAR_MM):
        return None

    outline, _ = even(points[:, :2], 81)
    corners = outline[[0, *find_corners(outline), 80]]
    sides = np.diff(corners, axis=0)
    tilts = np.degrees((np.arctan2(sides[:, 1], sides[:, 0]) + np.pi / 4) % (np.pi / 2) - np.pi / 4)
    is_level = np.abs(sides[:, 0]) > np.abs(sides[:, 1])

    if is_level.sum() != 2:
        return None

    level, upright = tilts[is_level].mean(), tilts[~is_level].mean()

    return {"closing gap": complex(*(corners[4] - corners[0])) / np.ptp(outline, axis=0).mean(), "level sides tilt": level,
            "upright sides tilt": upright, "box, leaning": np.radians(level - upright) / 2}


def line_errors(points):
    if not stylus_shapes.measure("line", points, stylus_shapes.MMG_MM):
        return None

    figures = measure_line(points[:, :2])

    return {"tilt": figures["tilt"], "bow": figures["signed bow"]}


def find_habit(people):
    counts = np.array([len(values) for values in people])
    means = np.array([values.mean() for values in people])
    overall = np.concatenate(people).mean()
    between = (counts * np.abs(means - overall) ** 2).sum() / (len(people) - 1)
    within = sum((np.abs(values - mean) ** 2).sum() for values, mean in zip(people, means)) / (counts.sum() - len(people))
    typical_count = (counts.sum() - (counts**2).sum() / counts.sum()) / (len(people) - 1)
    person = max(0, (between - within) / typical_count)

    return person / max(person + within, 1e-12)


def correlate(first, second):
    first, second = first - first.mean(), second - second.mean()

    return (first * second.conj()).sum().real / max(np.sqrt((np.abs(first) ** 2).sum() * (np.abs(second) ** 2).sum()), 1e-12)


def collect(folders, find):
    """One dictionary of rows per pace, by person, leaving out people with fewer than four usable drawings."""
    drawings = {pace: {person: [row for path in paths if (points := stylus_shapes.read(path)) is not None and (row := find(points))] for person, paths in people.items()} for pace, people in folders.items()}

    return {pace: {person: rows for person, rows in people.items() if len(rows) >= 4} for pace, people in drawings.items()}


def show(title, drawings):
    random = np.random.default_rng(1)
    print(f"\n{title}, people: {[len(people) for people in drawings.values()]}\n{'':24}" + "".join(f"{f'habit, {pace}':>22}" for pace in drawings) + f"{'other paces':>14}")

    for name in next(iter(next(iter(drawings.values())).values()))[0]:
        cells = []

        for people in drawings.values():
            values = [np.array([row[name] for row in rows]) for rows in people.values()]
            again = [find_habit([values[index] for index in random.integers(0, len(values), len(values))]) for _ in range(400)]
            low, high = np.quantile(again, [0.1, 0.9])
            cells.append(f"{find_habit(values):.2f} ({low:.2f}-{high:.2f})")

        links = []

        for first, second in (("slow", "medium"), ("medium", "fast"), ("slow", "fast")):
            both = sorted(drawings[first].keys() & drawings[second].keys())
            links.append(correlate(*(person_means(drawings[pace], both, name) for pace in (first, second))))

        print(f"{name:24}" + "".join(f"{cell:>22}" for cell in cells) + f"{np.mean(links):14.2f}")


def person_means(people, names, error):
    return np.array([np.mean([row[error] for row in people[name]]) for name in names])


def main(folder):
    subjects = sorted((folder / "dollar" / "xml_logs").iterdir())
    paces = stylus_shapes.PACES
    circles, boxes = (collect({pace: {subject.name: sorted((subject / pace).glob(f"{kind}*.xml")) for subject in subjects} for pace in paces}, find)
                      for kind, find in (("circle", circle_errors), ("rectangle", box_errors)))
    lines = collect({pace: {person.name.split("-")[0]: sorted(person.glob("*-line-*.xml")) for person in sorted((folder / "mmg").glob(f"*-stylus-{pace.upper()}"))} for pace in paces}, line_errors)

    show("Circles", circles)
    show("Boxes", boxes)
    show("Lines", lines)
    print("\nDo people who lean circles lean boxes the same way?")

    for pace in paces:
        both = sorted(circles[pace].keys() & boxes[pace].keys())
        circle, box = person_means(circles[pace], both, "oval, leaning only"), person_means(boxes[pace], both, "box, leaning")
        print(f"  {pace}: correlation {correlate(circle, box):.2f} over {len(both)} people, mean lean {circle.mean():.3f} and {box.mean():.3f}")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))

"""How real inks change colour with thickness, and which simple rule explains it. See ink_colours.py.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-colours.py library
       uv run --with numpy,scipy,scikit-image,pillow python measure-colours.py <round>...
The first saves numbers only, never pictures, in library-colours.json, for the sheets chosen by measure-library.py.

Rules tried, each fitted to one sheet at a time:
  one dye       what we draw today
  surface       one dye, plus a little coloured light reflected wherever there is ink
  two dyes      a second dye that shows more the thicker the ink
Misses are colour differences in Lab: 2 is just visible side by side, 10 is obvious.
"""

import importlib.util
import json
import multiprocessing
import pathlib
import sys

import numpy as np
from ink_colours import darken, find_amount, read_colours, to_lab
from PIL import Image
from scipy.optimize import least_squares

HERE = pathlib.Path(__file__).parent
specification = importlib.util.spec_from_file_location("measure_library", HERE / "measure-library.py")
measure_library = importlib.util.module_from_spec(specification)
specification.loader.exec_module(measure_library)


def draw(rule, values, amounts, white):
    dye = np.exp(values[:3])
    amounts = amounts[:, None]

    if rule == "surface":
        surface = np.exp(values[3:6])

        return surface + (1 - surface) * darken(amounts * dye, white)

    if rule == "two dyes":
        return darken(np.maximum(amounts * dye + amounts**2 * values[3:6], 0), white)

    return darken(amounts * dye, white)


def fit(rule, shares, white):
    """The rule's best colours for a sheet, choosing the amount of ink at each step freely."""
    wanted = to_lab(shares * white)
    found = np.maximum(find_amount(shares, white), 1e-3)
    amounts = found.mean(1) / found.mean()
    dye = np.log(np.median(found / amounts[:, None], 0))
    extra = {"one dye": [], "surface": [-5.0] * 3, "two dyes": [0.0] * 3}[rule]

    def miss(values):
        steps = np.exp(values[: len(shares)])
        # Keeps the usual amount at 1, or amounts and dye could trade places.
        return np.append((to_lab(draw(rule, values[len(shares) :], steps, white) * white) - wanted).ravel(), 10 * np.log(steps).mean())

    solved = least_squares(miss, np.concatenate([np.log(amounts), dye, extra]), loss="soft_l1", max_nfev=300)
    values = solved.x[len(shares) :]
    drawn = to_lab(draw(rule, values, np.exp(solved.x[: len(shares)]), white) * white)

    return values, np.linalg.norm(drawn - wanted, axis=1), np.exp(solved.x[: len(shares)])


def describe(shares, white):
    results = {}

    for rule in ("one dye", "surface", "two dyes"):
        values, misses, amounts = fit(rule, shares, white)
        results[rule] = {"values": np.round(values, 4).tolist(), "misses": np.round(misses, 2).tolist(), "amounts": np.round(amounts, 3).tolist()}

    return {"white": np.round(white, 4).tolist(), "shares": np.round(shares, 4).tolist(), "rules": results}


def measure_sheet(row):
    with Image.open(measure_library.LIBRARY / row["ink"] / row["file"]) as sheet:
        found = read_colours(measure_library.crop_writing(sheet))

    return found and {"ink": row["ink"], "paper": row["paper"], **describe(*found)}


def show(name, sheets):
    print(f"{name}, {len(sheets)} pictures")

    for rule in ("one dye", "surface", "two dyes"):
        misses = np.array([sheet["rules"][rule]["misses"] for sheet in sheets])
        ends = misses[:, [0, -1]].mean(1)
        print(f"  {rule:9} usual miss {np.median(misses.mean(1)):5.2f}, at the palest and darkest {np.median(ends):5.2f}, a tenth of pictures miss by {np.quantile(ends, 0.9):5.2f} there")


if __name__ == "__main__":
    if sys.argv[1] == "library":
        chosen = json.loads((HERE / "library-edges.json").read_text())

        with multiprocessing.Pool(3) as pool:
            sheets = [sheet for sheet in pool.imap(measure_sheet, chosen) if sheet]

        (HERE / "library-colours.json").write_text(json.dumps(sheets))

        for paper in sorted({sheet["paper"] for sheet in sheets}):
            show(paper, [sheet for sheet in sheets if sheet["paper"] == paper])
    else:
        for name in sys.argv[1:]:
            for path in sorted((HERE / "rounds" / name).glob("*.jpg")):
                found = read_colours(Image.open(path))

                if found:
                    show(f"{name} {path.stem}", [describe(*found)])

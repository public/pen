"""Where real ink is pale or dark along the line, over many inks, and the same for our renders. See ink_pooling.py.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-pooling.py library
       uv run --with numpy,scipy,scikit-image,pillow python measure-pooling.py <paper> <round>...
The first saves numbers only, never pictures, in library-pooling.json, for the sheets chosen by measure-library.py.
"""

import importlib.util
import json
import multiprocessing
import pathlib
import sys

import numpy as np
from ink_pooling import measure_pooling
from PIL import Image

HERE = pathlib.Path(__file__).parent
PAPERS = {"scan-cream": (58, "rhodia"), "scan-smooth-white": (58, "tomoe-river"), "scan-copy-paper": (55, "copy")}
specification = importlib.util.spec_from_file_location("measure_library", HERE / "measure-library.py")
measure_library = importlib.util.module_from_spec(specification)
specification.loader.exec_module(measure_library)


def measure_sheet(row):
    with Image.open(measure_library.LIBRARY / row["ink"] / row["file"]) as sheet:
        found = measure_pooling(measure_library.crop_writing(sheet), 55 if row["paper"] == "copy" else 58)

    return found and {"ink": row["ink"], "paper": row["paper"], **found}


def show(name, sheets):
    def middle(values):
        values = [value for value in values if value is not None]

        return f"{np.median(values):6.2f}" if values else "     -"

    print(f"\n{name}, {len(sheets)} pictures")
    print("  range 10% to 90%      ", middle([sheet["range"] for sheet in sheets]))

    for key in ("range in a letter", "width range in a letter"):
        print(f"  {key:24}", middle([sheet[key] for sheet in sheets]))

    for key in ("by height", "width by height", "by height, equal width", "by height, separate", "left to right, separate"):
        print(f"  {key:24}", *(middle([sheet[key][step] for sheet in sheets]) for step in range(len(sheets[0][key]))))

    for key in ("slopes", "sides", "level bits", "ends", "by direction"):
        print(f"  {key:24}", *(f"{part} {middle([sheet[key][part] for sheet in sheets])}  " for part in sheets[0][key]))

    darker = [sheet["by height"][-1] > sheet["by height"][0] for sheet in sheets if None not in (sheet["by height"][-1], sheet["by height"][0])]
    lower = [sheet["sides"]["level"] > 0 for sheet in sheets if sheet["sides"]["level"] is not None]
    right = [sheet["sides"]["upright"] > 0 for sheet in sheets if sheet["sides"]["upright"] is not None]
    print(f"  share of pictures: bottoms darker {np.mean(darker):.0%}, lower side of level lines darker {np.mean(lower):.0%}, right side of upright lines darker {np.mean(right):.0%}")

    for part in ("tone", "width"):
        gaps = [sheet["by direction"][f"rising {part}"] - sheet["by direction"][f"upright {part}"] for sheet in sheets if None not in (sheet["by direction"][f"rising {part}"], sheet["by direction"][f"upright {part}"])]

        if gaps:
            print(f"  rising against upright, {part}: {np.median(gaps):.2f}, lower in {np.mean(np.array(gaps) < 0):.0%} of {len(gaps)} pictures")

    for key in ("tone with width", "explained by height", "explained by left to right"):
        print(f"  {key:26}", middle([sheet[key] for sheet in sheets]))


if __name__ == "__main__":
    if sys.argv[1] == "library":
        chosen = json.loads((HERE / "library-edges.json").read_text())

        with multiprocessing.Pool(3) as pool:
            sheets = [sheet for sheet in pool.imap(measure_sheet, chosen) if sheet]

        (HERE / "library-pooling.json").write_text(json.dumps(sheets))

        for paper in sorted({sheet["paper"] for sheet in sheets}):
            show(paper, [sheet for sheet in sheets if sheet["paper"] == paper])
    else:
        microns, real_paper = PAPERS[sys.argv[1]]
        show(f"real {real_paper}", [sheet for sheet in json.loads((HERE / "library-pooling.json").read_text()) if sheet["paper"] == real_paper])

        for name in sys.argv[2:]:
            show(name, [measure_pooling(Image.open(HERE / "rounds" / name / f"{sys.argv[1]}.jpg"), microns)])

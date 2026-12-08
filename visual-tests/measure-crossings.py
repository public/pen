"""Crossings in many real inks, and in our renders. See ink_crossings.py.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-crossings.py library
       uv run --with numpy,scipy,scikit-image,pillow python measure-crossings.py <round>...

Each line gives how dense the middle of a crossing is against its arms (10%, 25%, half, 75% and 90% of crossings lie below), the share of crossings
over 1.5 and 1.9, and the usual tone along the arms every 0.2 line widths from the middle.
"""

import importlib.util
import json
import multiprocessing
import os
import pathlib
import sys

import numpy as np
from ink_crossings import measure_crossings
from PIL import Image

HERE = pathlib.Path(__file__).parent
# Other versions keep their pictures with the main one.
ROUNDS = pathlib.Path(os.environ.get("ROUNDS", HERE / "rounds"))
specification = importlib.util.spec_from_file_location("measure_library", HERE / "measure-library.py")
measure_library = importlib.util.module_from_spec(specification)
specification.loader.exec_module(measure_library)


def measure_sheet(row):
    with Image.open(measure_library.LIBRARY / row["ink"] / row["file"]) as sheet:
        found = measure_crossings(measure_library.crop_writing(sheet))

    return [{"ink": row["ink"], "paper": row["paper"], **crossing} for crossing in found]


def show(name, crossings):
    if not crossings:
        print(f"{name:44} none")
        return

    centres = np.array([crossing["centre"] / np.mean(crossing["plain"]) for crossing in crossings])
    along = np.median([np.mean(crossing["arms"], 0) for crossing in crossings], 0)
    print(
        f"{name:44} {len(crossings):4}, {np.median([crossing['width'] for crossing in crossings]):4.1f} px, middle "
        + " ".join(f"{value:.2f}" for value in np.quantile(centres, [0.1, 0.25, 0.5, 0.75, 0.9]))
        + f", over 1.5 {np.mean(centres > 1.5):4.0%}, over 1.9 {np.mean(centres > 1.9):4.0%}, along "
        + " ".join(f"{value:.2f}" for value in along[:15:2])
    )


if __name__ == "__main__":
    if sys.argv[1] == "library":
        chosen = json.loads((HERE / "library-edges.json").read_text())

        with multiprocessing.Pool(3) as pool:
            crossings = [crossing for sheet in pool.imap(measure_sheet, chosen) for crossing in sheet]

        (HERE / "library-crossings.json").write_text(json.dumps(crossings))

        for paper in sorted({crossing["paper"] for crossing in crossings}):
            show(paper, [crossing for crossing in crossings if crossing["paper"] == paper])
    else:
        for name in sys.argv[1:]:
            for path in sorted((ROUNDS / name).iterdir()):
                with Image.open(path) as picture:
                    show(f"{name} {path.stem}", measure_crossings(picture.convert("RGB")))

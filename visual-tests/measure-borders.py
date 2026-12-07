"""Sharp tone borders in many real inks, and in our renders. See ink_borders.py.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-borders.py library
       uv run --with numpy,scipy,scikit-image,pillow python measure-borders.py <round>...
"""

import importlib.util
import json
import multiprocessing
import pathlib
import sys

import numpy as np
from ink_borders import DISTANCES, measure_borders
from PIL import Image, ImageFilter

HERE = pathlib.Path(__file__).parent
specification = importlib.util.spec_from_file_location("measure_library", HERE / "measure-library.py")
measure_library = importlib.util.module_from_spec(specification)
specification.loader.exec_module(measure_library)


def measure_sheet(row):
    with Image.open(measure_library.LIBRARY / row["ink"] / row["file"]) as sheet:
        found = measure_borders(measure_library.crop_writing(sheet))

    return found and {"ink": row["ink"], "paper": row["paper"], **found}


def show(name, sheets):
    places = np.sum([sheet["places by distance"] for sheet in sheets], 0)
    borders = np.sum([sheet["borders by distance"] for sheet in sheets], 0)
    usual = borders.sum() / places.sum()
    facing, known = np.sum([sheet["dark faces join"] for sheet in sheets], 0)
    each = [100 * sheet["borders"] / sheet["length"] for sheet in sheets]
    kinds = {kind: sum(sheet["kinds"][kind] for sheet in sheets) / max(borders.sum(), 1) for kind in ("wider", "tip", "alike")}
    print(
        f"{name:40} {len(sheets):3} pictures, borders per 100 widths {np.median(each):4.1f}, "
        + ", ".join(f"{kind} {share:4.0%}" for kind, share in kinds.items())
        + f", dark side faces the meeting {facing / max(known, 1):.0%} of {known}, by distance "
        + " ".join(f"{rate:.2f}" for rate in borders / np.maximum(places, 1) / max(usual, 1e-9))
    )


if __name__ == "__main__":
    print("Distances from where lines meet, in line widths: up to", *DISTANCES[:-1], "and further")

    if sys.argv[1] == "library":
        chosen = json.loads((HERE / "library-edges.json").read_text())

        with multiprocessing.Pool(3) as pool:
            sheets = [sheet for sheet in pool.imap(measure_sheet, chosen) if sheet]

        (HERE / "library-borders.json").write_text(json.dumps(sheets))

        for paper in sorted({sheet["paper"] for sheet in sheets}):
            show(paper, [sheet for sheet in sheets if sheet["paper"] == paper])
    else:
        for name in sys.argv[1:]:
            for path in sorted((HERE / "rounds" / name).glob("*.jpg")):
                picture = Image.open(path)

                # The scanner sharpened the scans by an unknown amount.
                for amount in (0, 1.2, 2.5):
                    blurred = picture.filter(ImageFilter.Kernel((3, 3), [1, 2, 1, 2, 4, 2, 1, 2, 1]))
                    sharpened = Image.fromarray(np.clip(np.asarray(picture) + amount * (np.asarray(picture, float) - np.asarray(blurred)), 0, 255).astype(np.uint8))
                    found = measure_borders(sharpened)

                    if found:
                        show(f"{name} {path.stem} {amount}", [found])
                    else:
                        print(f"{name} {path.stem} {amount}: too little line found")

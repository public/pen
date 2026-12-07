"""Extra dye along the outline of real ink, and of our renders, with the scanner's sharpening taken out. See ink_rims.py.

Usage: uv run --with numpy,scipy,scikit-image,pillow python measure-rims.py library
       uv run --with numpy,scipy,scikit-image,pillow python measure-rims.py <round>...
Rounds need lines at least ten pixels wide: nibWidth 0.68 and letterSize 5 at a scan's size. They are sharpened here as the scanner did.

A line is modelled as a flat band of dye with a rim, then blurred, stored as a picture and sharpened. The rim is how much more dye the very edge holds
than the middle, as a share, fading over one pixel of about 58 microns. Below 0 the ink thins out towards the edge.
"""

import importlib.util
import json
import multiprocessing
import pathlib
import sys

import numpy as np
from ink_rims import PLACES, measure_rims
from PIL import Image
from scipy import ndimage, optimize

HERE = pathlib.Path(__file__).parent
specification = importlib.util.spec_from_file_location("measure_library", HERE / "measure-library.py")
measure_library = importlib.util.module_from_spec(specification)
specification.loader.exec_module(measure_library)

# Fitted to every sixth sheet, then held, because one scanner made them all.
SHARPENING, SHARPENING_REACH = 5.95, 0.44
FINENESS = 10
ACROSS = np.arange(-20, 40, 1 / FINENESS)


def to_stored(light):
    return np.where(light <= 0.0031308, light * 12.92, 1.055 * np.maximum(light, 1e-9) ** (1 / 2.4) - 0.055)


def to_light(stored):
    return np.where(stored <= 0.04045, stored / 12.92, ((stored + 0.055) / 1.055) ** 2.4)


def sharpen(picture):
    stored = np.asarray(picture.convert("RGB")) / 255
    sharper = stored + SHARPENING * (stored - ndimage.gaussian_filter(stored, (SHARPENING_REACH, SHARPENING_REACH, 0)))

    return Image.fromarray((np.clip(sharper, 0, 1) * 255).round().astype(np.uint8))


def draw_line(blur, rim, found):
    paper = to_light(found["paper"] / 255)
    density = np.log(paper / to_light((found["paper"] - found["step"]) / 255))
    from_edge = np.minimum(ACROSS, 2 * found["half"] - ACROSS)
    dye = np.where(from_edge > 0, density * (1 + rim * np.exp(-np.maximum(from_edge, 0))), 0)
    stored = to_stored(ndimage.gaussian_filter1d(paper * np.exp(-dye), blur * FINENESS))
    stored = np.minimum(stored + SHARPENING * (stored - ndimage.gaussian_filter1d(stored, SHARPENING_REACH * FINENESS)), 1) * 255
    strength = (found["paper"] - stored) / (found["paper"] - np.interp(found["half"], ACROSS, stored))
    edge = (ACROSS > -3) & (ACROSS < 0.6 * found["half"])

    return np.interp(PLACES + np.interp(0.5, strength[edge], ACROSS[edge]), ACROSS, strength)


def fit_rim(found):
    profile = np.array(found["profile"])
    edge = (PLACES >= -1) & (PLACES <= 1.5)
    wanted = np.interp(PLACES, PLACES - np.interp(0.5, profile[edge], PLACES[edge]), profile)
    fitted = optimize.least_squares(lambda values: draw_line(*values, found) - wanted, [0.8, 0], bounds=([0.3, -0.8], [2, 3]))

    return {**found, "blur": float(fitted.x[0]), "true rim": float(fitted.x[1])}


def measure_sheet(row):
    with Image.open(measure_library.LIBRARY / row["ink"] / row["file"]) as sheet:
        found = measure_rims(measure_library.crop_writing(sheet))

    return found and {"ink": row["ink"], "sheet": row["paper"], **fit_rim(found)}


if __name__ == "__main__":
    if sys.argv[1] == "library":
        with multiprocessing.Pool(3) as pool:
            sheets = [sheet for sheet in pool.imap(measure_sheet, json.loads((HERE / "library-edges.json").read_text())) if sheet]

        (HERE / "library-rims.json").write_text(json.dumps(sheets))

        for paper in sorted({sheet["sheet"] for sheet in sheets}):
            own = [sheet for sheet in sheets if sheet["sheet"] == paper]
            print(f"{paper:12} {len(own)} sheets, true rim at 10, 25, 50, 75 and 90%:", np.round(np.quantile([sheet["true rim"] for sheet in own], [0.1, 0.25, 0.5, 0.75, 0.9]), 2))
    else:
        for name in sys.argv[1:]:
            for path in sorted((HERE / "rounds" / name).glob("*.jpg")):
                found = measure_rims(sharpen(Image.open(path)))

                if found:
                    found = fit_rim(found)
                    print(f"{name} {path.stem:20} true rim {found['true rim']:+.2f}, dark inside {found['rim']:.3f}, pale outside {found['halo']:.3f}")
                else:
                    print(f"{name} {path.stem}: too few wide lines")

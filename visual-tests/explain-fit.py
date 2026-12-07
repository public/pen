"""Says what a refined fit can and cannot tell us, from the slopes saved by refine-fit.js.

Usage: uv run --with numpy python explain-fit.py <fit name>

1. Settings: how well each is pinned down, and which others can stand in for it.
2. Errors: what is left, and what would be left if every setting could move freely, limits included.
   What remains then is a gap in the simulation, as far as the slopes at this fit can show.
"""

import json
import pathlib
import sys

import numpy as np

fit = json.loads((pathlib.Path(__file__).parent / "fits" / f"{sys.argv[1]}.json").read_text())
names = [f"{setting['paper'].removeprefix('scan-')} {setting['name']}" if setting["paper"] else setting["name"] for setting in fit["settings"]]
places = np.array([setting["place"] for setting in fit["settings"]])
misses = np.array([entry["miss"] for entry in fit["misses"]])
weights = np.array([entry["weight"] for entry in fit["misses"]])
slopes = np.array(fit["slopes"]).T

print("score by round", [round(score, 2) for score in fit["history"]], "after renders", fit["renderCounts"])

# One tolerance of error in every measurement. A setting that could then be anywhere has a spread of 0.29 of its range.
information = slopes.T @ slopes + np.eye(len(names)) / 0.29**2
covariance = np.linalg.inv(information)
spread = np.sqrt(np.diag(covariance))
likeness = covariance / np.outer(spread, spread)

print("\nsetting                          value  uncertain by  mixed up with (shares of the slider's range)")

for index, name in enumerate(names):
    setting = fit["settings"][index]
    values = fit["papers"][setting["paper"]] if setting["paper"] else fit["shared"]
    value = fit["results"][setting["paper"]]["sharpening"] if setting["name"] == "sharpening" else values[setting["name"]]
    others = [other for other in np.argsort(-np.abs(likeness[index])) if other != index and abs(likeness[index, other]) > 0.6][:3]
    limit = " AT LIMIT" if places[index] in (0, 1) else ""
    print(f"{name:30} {value:7.3f}  {spread[index]:8.2f}     {', '.join(names[other] for other in others)}{limit}")


def reduce_freely(entry_weights):
    """Least squares within the sliders' limits, by projected gradient steps."""
    pulled = slopes * np.sqrt(entry_weights)[:, None]
    target = misses * np.sqrt(entry_weights)
    step = 1 / np.linalg.norm(pulled, 2) ** 2
    moves = np.zeros(len(names))
    ahead = moves
    momentum = 1.0

    for _ in range(20000):
        moved = np.clip(places + ahead - step * pulled.T @ (pulled @ ahead + target), 0, 1) - places
        next_momentum = (1 + np.sqrt(1 + 4 * momentum**2)) / 2
        ahead = moved + (momentum - 1) / next_momentum * (moved - moves)
        moves, momentum = moved, next_momentum

    return misses + slopes @ moves


together = reduce_freely(weights)

print("\nerror, in tolerances                    now  best mix  if only this mattered")

for index in np.argsort(-np.abs(misses)):
    if abs(misses[index]) < 1.5:
        break

    entry = fit["misses"][index]
    alone = np.zeros(len(misses))
    alone[index] = 1
    print(f"{entry['paper'].removeprefix('scan-'):13} {entry['name']:20} {misses[index]:7.1f} {together[index]:8.1f} {reduce_freely(alone)[index]:8.1f}")

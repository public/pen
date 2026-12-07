"""What a line dries to if surface tension keeps its film in one smooth arc, as real ink's should.

The outline stays where the nib left it. Liquid leaves by drying and by soaking in, evenly along the paper, and the arc
sinks, so liquid from inside has to flow out to replace what the edges lose. That one flow also carries the dye.
Usage: uv run --with numpy python film_kept_level.py
"""

import numpy as np

SURFACE_TENSION = 0.063  # N/m, fountain pen ink, Kim 2011
VISCOSITY = 0.0038  # Pa s, same ink


def levelling_seconds(depth_um, width_mm):
    wave = 2 * np.pi / (width_mm * 1e-3)
    return 3 * VISCOSITY / (SURFACE_TENSION * (depth_um * 1e-6) ** 3 * wave**4)


def dry(soaking_share, cells, mixing=0.0004, width=0.45, seconds=7.0, left=0.02):
    """Dye against distance from the middle. Depth is 1 on average at the start; mixing is in mm2/s."""
    half = width / 2
    cell = half / cells
    walls = np.linspace(0, half, cells + 1)
    # Average depth of the arc over each cell, for an average of 1.
    filled = 1.5 * (walls - walls**3 / (3 * half**2))
    arc = np.diff(filled) / cell
    dye = arc.copy()
    paper = np.zeros(cells)
    amount = 1.0
    loss = 1 / seconds
    # Liquid crossing each wall when the arc sinks while every spot loses the same: from keeping the volume.
    crossing = loss * (filled - walls)
    crossing[[0, -1]] = 0

    while amount > left:
        depth = amount * arc
        thinnest = depth.min()
        step = min(0.2 * cell * thinnest / max(crossing.max(), 1e-9), 0.2 * cell**2 / mixing, 0.1 * thinnest / loss, 0.01)
        strength = dye / depth
        carried = np.zeros(cells + 1)
        carried[1:-1] = crossing[1:-1] * strength[:-1] - mixing * np.minimum(depth[:-1], depth[1:]) * np.diff(strength) / cell
        soaked = soaking_share * loss * strength * step
        dye += -np.diff(carried) / cell * step - soaked
        paper += soaked
        amount -= loss * step

    return paper + dye


print("seconds for surface tension to level a 0.45 mm line")
for depth in (40, 20, 10, 5, 2, 1):
    print(f"  film {depth:2} microns: {levelling_seconds(depth, 0.45):.4f}")

print("\ndye from the middle to the edge, in tenths of the half width")
for soaking in (1, 0.75, 0.5, 0.25, 0):
    for mixing in (0.0004, 0.01):
        for cells in (10, 40):
            found = dry(soaking, cells, mixing).reshape(10, -1).mean(axis=1)
            print(f"  soaks in {soaking:4.0%}, mixing {mixing:.4f}, {cells} cells:", *[f"{value:.2f}" for value in found], f" total {found.mean():.3f}")

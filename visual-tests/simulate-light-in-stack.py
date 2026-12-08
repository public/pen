"""Follows light through one sheet of paper, then through the same sheet on a stack, and reports how far away it comes out."""

import numpy as np

PATHS = 400_000
WEIGHT = 80
THICKNESS_MM = WEIGHT / 750_000 * 1000
AIR_GAP_MM = 0.01
LINE_WIDTH_MM = 0.5


def scattering_for_opacity(pile, opacity):
    a = (1 / pile + pile) / 2
    b = (1 / pile - pile) / 2
    low, high = 0.5, 40

    for _ in range(50):
        power = (low + high) / 2

        if 1 / (a + b / np.tanh(b * power)) / pile < opacity:
            low = power
        else:
            high = power

    return power, (a - 1) * power


def follow(sheets, pile, opacity, seed=1):
    scatter_power, absorb_power = scattering_for_opacity(pile, opacity)
    # Kubelka and Munk's figures, as rates for single bounces in every direction.
    bounce = 4 / 3 * scatter_power / THICKNESS_MM
    absorb = absorb_power / 2 / THICKNESS_MM
    random = np.random.default_rng(seed)
    position = np.zeros((PATHS, 2))
    depth = np.zeros(PATHS)
    sheet = np.zeros(PATHS, int)
    weight = np.ones(PATHS)
    down = np.sqrt(random.random(PATHS))
    angle = random.random(PATHS) * 2 * np.pi
    side = np.sqrt(1 - down**2)
    direction = np.stack([side * np.cos(angle), side * np.sin(angle), down], 1)
    distances, weights, deepest_out = [], [], []
    deepest = np.zeros(PATHS, int)

    while len(depth):
        step = -np.log(1 - random.random(len(depth))) / bounce
        vertical = direction[:, 2]
        to_face = np.where(vertical > 0, (THICKNESS_MM - depth) / np.maximum(vertical, 1e-9), depth / np.maximum(-vertical, 1e-9))
        crosses = step >= to_face
        travelled = np.where(crosses, to_face, step)
        position = position + direction[:, :2] * travelled[:, None]
        weight = weight * np.exp(-absorb * travelled)
        going_down = vertical > 0
        depth = np.where(crosses, np.where(going_down, 0.0, THICKNESS_MM), depth + vertical * travelled)
        sheet = sheet + np.where(crosses, np.where(going_down, 1, -1), 0)
        out = sheet < 0
        distances.append(np.hypot(*position[out].T))
        weights.append(weight[out])
        deepest_out.append(deepest[out])
        position = position + direction[:, :2] * np.where(crosses, AIR_GAP_MM / np.maximum(np.abs(vertical), 0.02), 0)[:, None]
        deepest = np.maximum(deepest, sheet)
        turned = random.random(len(depth)) * 2 - 1
        angle = random.random(len(depth)) * 2 * np.pi
        side = np.sqrt(1 - turned**2)
        fresh = np.stack([side * np.cos(angle), side * np.sin(angle), turned], 1)
        direction = np.where(crosses[:, None], direction, fresh)
        stay = ~out & (sheet < sheets) & (weight > 1e-4)
        position, depth, sheet, weight, direction, deepest = (x[stay] for x in (position, depth, sheet, weight, direction, deepest))

    return np.concatenate(distances), np.concatenate(weights), np.concatenate(deepest_out)


def light_lost_beside_line(distance, weight, from_edge):
    """Share of light missing at a point beside a long black line, because it went in under the line."""
    angles = np.linspace(0, 2 * np.pi, 64, endpoint=False)
    lost = 0

    for angle in angles:
        across = distance * np.cos(angle)
        lost += weight[(across > from_edge) & (across < from_edge + LINE_WIDTH_MM)].sum()

    return lost / len(angles) / weight.sum()


for name, pile, opacity in [("office white", 0.88, 0.93), ("cream", 0.86, 0.93), ("thin notepad", 0.8, 0.88)]:
    print(f"\n{name}: pile {pile}, opacity {opacity}")

    for sheets in (1, 12):
        distance, weight, deepest = follow(sheets, pile, opacity)
        below = deepest > 0
        share = weight[below].sum() / weight.sum()
        mean = np.average(distance, weights=weight)
        near = np.average(distance[~below], weights=weight[~below])
        far = np.average(distance[below], weights=weight[below]) if below.any() else 0
        beside = [100 * light_lost_beside_line(distance, weight, edge) for edge in (0.02, 0.05, 0.1, 0.2, 0.3, 0.5)]
        exponential = np.random.default_rng(2).exponential(0.04, PATHS)
        print(f"  {sheets:2} sheets: comes back {weight.sum() / PATHS:.3f}, mean {mean:.3f} mm; top sheet only {near:.3f}, via lower sheets {far:.3f} ({100 * share:.1f}%)")
        print("     % lost beside a line at .02 .05 .1 .2 .3 .5 mm:", " ".join(f"{x:.1f}" for x in beside))

print("\nplayground now, 0.04 mm:", " ".join(f"{100 * light_lost_beside_line(exponential, np.ones(PATHS), e):.1f}" for e in (0.02, 0.05, 0.1, 0.2, 0.3, 0.5)))

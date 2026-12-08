"""Compares the speed and pressure of strokes recorded in inkField's gallery with our pen on the same curves.

    uv run --no-project --with numpy python recorded_strokes.py <folder of recordings> [mm per pixel]

Recordings: github.com/ileivoivm/inkField, gallery/recordings. Each painter keeps the copyright, so keep them out of this project.
"""

import json
import pathlib
import subprocess
import sys

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
RATE = 60
# A guess: one page pixel on an iPad that is not zoomed. It changes our pace, not theirs.
MM_PER_PIXEL = float(sys.argv[2]) if len(sys.argv) > 2 else 0.19
MOST_STROKES = 40


def blur(values, sigma):
    reach = int(4 * sigma) + 1
    weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / sigma) ** 2)

    return np.convolve(np.pad(values, reach, mode="reflect", reflect_type="odd"), weights / weights.sum(), mode="valid")


def read_strokes(path):
    strokes, stroke = [], None

    for event in json.loads(path.read_text())["events"]:
        kind = event.get("m")

        if kind == "mp":
            # Some brushes shift each saved position at random. Those strokes are not what the hand did.
            stroke = [] if event.get("strokeData", {}).get("pathRotation") == 0 else None
        elif kind == "md" and stroke is not None:
            stroke.append([event["t"] / 1000, event["x"], -event["y"], event.get("p", np.nan)])
        elif kind == "mr" and stroke is not None:
            strokes.append(np.array(stroke))
            stroke = None

    return [stroke for stroke in strokes if is_usable(stroke)]


def is_usable(stroke):
    if len(stroke) < 25 or np.diff(stroke[:, 0]).max() > 0.06 or np.diff(stroke[:, 0]).min() <= 0:
        return False

    return np.hypot(*np.diff(stroke[:, 1:3], axis=0).T).sum() > 100


def resample(stroke):
    times = np.arange(stroke[0, 0], stroke[-1, 0], 1 / RATE)

    return np.column_stack([times] + [np.interp(times, stroke[:, 0], stroke[:, column]) for column in (1, 2, 3)])


def record(samples, random, jitter):
    """Samples our pen as their page would: 60 times a second, to the nearest pixel, each a little late or early."""
    samples = np.array(samples)
    samples[:, 1:3] /= MM_PER_PIXEL
    times = np.arange(samples[0, 0], samples[-1, 0], 1 / RATE)
    taken = times + random.uniform(-jitter, jitter, len(times))

    return np.column_stack([times] + [np.interp(taken, samples[:, 0], samples[:, column]).round(0 if column < 3 else 3) for column in (1, 2, 3)])


def correlate(first, second):
    if np.std(first) < 1e-6 or np.std(second) < 1e-6:
        return np.nan

    return np.corrcoef(first, second)[0, 1]


def share_by_frequency(stroke):
    """How much speed varies in each band, as a share of mean speed, leaving out the first and last 0.2 s."""
    x, y = blur(stroke[:, 1], 0.7), blur(stroke[:, 2], 0.7)
    speed = np.hypot(np.gradient(x), np.gradient(y))[12:-12]

    if len(speed) < 40:
        return {}

    window = np.hanning(len(speed))
    power = 2 * np.abs(np.fft.rfft((speed - speed.mean()) * window)) ** 2 / (len(speed) * (window**2).sum())
    frequencies = np.fft.rfftfreq(len(speed), 1 / RATE)
    figures = {"spread without ends": speed.std() / speed.mean()}

    for low, high in ((1, 4), (4, 8), (8, 14), (14, 25)):
        figures[f"{low} to {high} Hz"] = np.sqrt(power[(frequencies >= low) & (frequencies < high)].sum()) / speed.mean()

    return figures


def measure(stroke):
    stroke = resample(stroke)

    if len(stroke) < 20:
        return None

    x, y = blur(stroke[:, 1], 1.5), blur(stroke[:, 2], 1.5)
    vx, vy = np.gradient(x) * RATE, np.gradient(y) * RATE
    speed = np.hypot(vx, vy)
    mean = speed.mean()
    smooth = blur(speed, 4)
    moving = np.hypot(x - x[-1], y - y[-1]) > 2
    travelled = np.cumsum(speed)[: len(moving) - moving[::-1].argmax()]
    turning = np.abs(vx * np.gradient(vy) - vy * np.gradient(vx)) * RATE
    bending = turning / np.maximum(speed, 0.05 * mean) ** 3
    middle = slice(6, -6)
    bent = (bending[middle] > 1 / 400) & (bending[middle] < 1 / 5) & (speed[middle] > 0.1 * mean)
    inner = smooth[1:-1]
    peaks = (inner > smooth[:-2]) & (inner >= smooth[2:])
    slope = np.nan

    if bent.sum() > 12 and np.ptp(np.log(bending[middle][bent])) > 1:
        slope = np.polyfit(-np.log(bending[middle][bent]), np.log(speed[middle][bent]), 1)[0]

    pressure = stroke[:, 3]
    has_pressure = np.isfinite(pressure).all() and np.ptp(pressure) > 0.01
    figures = {
        "seconds": len(stroke) / RATE,
        "mean speed, mm/s": mean * MM_PER_PIXEL,
        "speed spread / mean": speed[middle].std() / mean,
        "speed peaks a second": peaks.sum() / (len(stroke) / RATE),
        "share nearly still": (speed[middle] < 0.1 * mean).mean(),
        "speed ~ radius ^": slope,
        "time in last 15%": (travelled > 0.85 * travelled[-1]).mean(),
    }

    figures |= share_by_frequency(stroke)

    if has_pressure:
        body = pressure[middle]
        typical = np.median(body)
        reached = np.flatnonzero(pressure > 0.8 * typical)
        figures |= {
            "pressure spread / mean": body.std() / body.mean(),
            "ms to 80% pressure": reached[0] * 1000 / RATE,
            "ms from 80% to lift": (len(pressure) - 1 - reached[-1]) * 1000 / RATE,
            "pressure with speed": correlate(body, speed[middle]),
            "pressure with moving down": correlate(body, -vy[middle]),
            "pressure with height": correlate(body, y[middle]),
            "pressure with time": correlate(body, np.arange(len(body))),
        }

    return figures


def summarise(strokes):
    figures = [found for found in map(measure, strokes) if found]
    names = max(figures, key=len, default={})

    return {name: np.nanmedian([found.get(name, np.nan) for found in figures]) for name in names}


def perform(strokes, looseness, settings=None):
    requests = []

    for seed, stroke in enumerate(strokes):
        x, y = (blur(stroke[:, column], 1.5) * MM_PER_PIXEL for column in (1, 2))
        points = [[x[0], y[0]]]

        for point in zip(x, y):
            if np.hypot(point[0] - points[-1][0], point[1] - points[-1][1]) > 0.8:
                points.append(list(point))

        requests.append({"points": points, "looseness": looseness, "seed": seed + 1, "settings": settings or {}})

    answer = subprocess.run(["node", HERE / "recorded_strokes.js"], input=json.dumps(requests), capture_output=True, text=True, check=True)

    return json.loads(answer.stdout)


def main(folder):
    random = np.random.default_rng(1)
    groups = {"theirs": [], "ours": [], "ours, uneven sampling": [], "ours, looseness 0.8": [], "ours, fluency 0.42": []}
    count = 0

    for path in sorted(pathlib.Path(folder).glob("*.json"), key=lambda path: int(path.stem)):
        strokes = [stroke for stroke in read_strokes(path) if np.isfinite(stroke[:, 3]).all()]

        if len(strokes) < 8:
            continue

        strokes = [strokes[index] for index in np.linspace(0, len(strokes) - 1, min(MOST_STROKES, len(strokes))).astype(int)]
        count += len(strokes)
        on_curve, loose = perform(strokes, 0), perform(strokes, 0.8)
        groups["theirs"].append(summarise(strokes))
        groups["ours"].append(summarise([record(samples, random, 0) for samples in on_curve]))
        groups["ours, uneven sampling"].append(summarise([record(samples, random, 0.004) for samples in on_curve]))
        groups["ours, looseness 0.8"].append(summarise([record(samples, random, 0) for samples in loose]))
        groups["ours, fluency 0.42"].append(summarise([record(samples, random, 0) for samples in perform(strokes, 0, {"drawingFluency": 0.42})]))

    print(f"{len(groups['theirs'])} paintings, {count} strokes. Median painting, with the middle half of theirs")

    for name in groups["theirs"][0]:
        theirs = [found[name] for found in groups["theirs"]]
        low, high = np.nanpercentile(theirs, [25, 75])
        ours = "  ".join(f"{np.nanmedian([found.get(name, np.nan) for found in groups[group]]):8.3f}" for group in list(groups)[1:])
        print(f"{name:28} {np.nanmedian(theirs):8.3f} ({low:7.3f} to {high:7.3f})  {ours}")

    print("ours:", ", ".join(list(groups)[1:]))


main(sys.argv[1])

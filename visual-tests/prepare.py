"""Builds a blind test from two capture rounds, or unpacks an old version so it can be captured.

    python3 visual-tests/prepare.py version r81
    python3 visual-tests/prepare.py test trapped-light r81 "Before" r90 "Trapped light" [shot ...]

A captions.json in the first round, from shot to text, tells the judge what each pair shows.
"""

import json
import os
import pathlib
import random
import secrets
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
REPEATS = 2
SEEN_AT_REAL_SIZE = ("reading-", "web-")


def has_folder(tag, folder):
    return subprocess.run(["git", "-C", HERE.parent, "cat-file", "-e", f"{tag}:{folder}"], capture_output=True).returncode == 0


def unpack_version(tag):
    target = HERE / "versions" / tag
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    archive = subprocess.run(
        ["git", "-C", HERE.parent, "archive", tag, "index.html", "style.css", "src", "rooms", *(folder for folder in ("assets", "vendor") if has_folder(tag, folder))], check=True, capture_output=True
    ).stdout
    subprocess.run(["tar", "-x", "-C", target], input=archive, check=True)
    print(f"http://localhost:4747/visual-tests/versions/{tag}/index.html")


def build_test(name, first_round, first_label, second_round, second_label, *chosen):
    rounds = [HERE / "rounds" / first_round, HERE / "rounds" / second_round]
    files = {path.stem: path.name for path in rounds[0].glob("*.*") if path.suffix != ".json" and (rounds[1] / path.name).exists()}
    written = rounds[0] / "captions.json"
    captions = json.loads(written.read_text()) if written.exists() else {}
    shots = sorted(files)

    if chosen:
        missing = set(chosen) - set(shots)

        if missing:
            raise SystemExit(f"Not in both rounds: {', '.join(sorted(missing))}")

        shots = list(chosen)

    if len(shots) <= REPEATS:
        raise SystemExit("The two rounds share too few shots")

    chance = random.SystemRandom()
    swaps = [index % 2 == 0 for index in range(len(shots))]
    chance.shuffle(shots)
    chance.shuffle(swaps)

    questions = [(shot, swapped, False) for shot, swapped in zip(shots, swaps)]
    # Repeats come from the first half, so they are not shown twice in a row.
    repeated = chance.sample(questions[: max(REPEATS, len(questions) // 2)], REPEATS)
    questions += [(shot, not swapped, True) for shot, swapped, _ in repeated]

    target = HERE / "blind" / name
    target.mkdir(parents=True)
    pairs, answers = [], []

    for shot, swapped, again in questions:
        pictures = []

        for side in (1, 0) if swapped else (0, 1):
            picture = secrets.token_hex(6) + pathlib.Path(files[shot]).suffix
            shutil.copyfile(rounds[side] / files[shot], target / picture)
            os.utime(target / picture, (0, 0))
            pictures.append(picture)

        pairs.append({"pictures": pictures, "realSize": shot.startswith(SEEN_AT_REAL_SIZE), "caption": captions.get(shot)})
        answers.append({"shot": shot, "order": [1, 0] if swapped else [0, 1], "again": again})

    (target / "pairs.json").write_text(json.dumps(pairs))
    (target / "key.json").write_text(json.dumps({"labels": [first_label, second_label], "answers": answers}))
    print(f"{len(pairs)} pairs: http://localhost:4747/visual-tests/blind-test.html?test={name}")


if sys.argv[1:2] == ["version"] and len(sys.argv) == 3:
    unpack_version(sys.argv[2])
elif sys.argv[1:2] == ["test"] and len(sys.argv) >= 7:
    build_test(*sys.argv[2:])
else:
    raise SystemExit(__doc__)

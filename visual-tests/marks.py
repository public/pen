"""Marks people make on a page, as exact curves in millimetres: lists of strokes, each a list of x, y and whether it is a corner."""

import json
import pathlib
import subprocess

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent


def along(function, count=41):
    return [[*function(t), 0] for t in np.linspace(0, 1, count)]


def line(start, end):
    return [along(lambda t: (start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t), 9)]


def ellipse(width, height, start=110):
    turn = np.radians(start)

    return [along(lambda t: (width / 2 * np.cos(turn + 2 * np.pi * t), height / 2 * np.sin(turn + 2 * np.pi * t)), 49)]


def box(width, height):
    corners = [(0, 0), (0, -height), (width, -height), (width, 0), (0, 0)]
    points = []

    for start, end in zip(corners, corners[1:]):
        points += [[start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t, int(t == 0 and bool(points))] for t in np.linspace(0, 1, 8, endpoint=False)]

    return [points + [[0, 0, 0]]]


def arrow():
    shaft = along(lambda t: (38 * t, 12 * np.sin(np.pi * t * 0.8) - 6 * t))
    tip, before = np.array(shaft[-1][:2]), np.array(shaft[-4][:2])
    back = np.arctan2(*(before - tip)[::-1])
    barbs = [tip + 6 * np.array([np.cos(back + side), np.sin(back + side)]) for side in (0.5, -0.5)]

    return [shaft, [[*barbs[0], 0], [*tip, 1], [*barbs[1], 0]]]


def spiral():
    return [along(lambda t: ((1 + 11 * t) * np.cos(7 * np.pi * t), (1 + 11 * t) * np.sin(7 * np.pi * t)), 141)]


def squiggle():
    return [along(lambda t: (48 * t - 5 * np.sin(10 * np.pi * t), 5 * np.cos(10 * np.pi * t)), 121)]


def perform(requests, source=None):
    """`source` is the src folder of another version, to compare with."""
    answer = subprocess.run(["node", HERE / "perform-shapes.js", *([source] if source else [])], input=json.dumps(requests), capture_output=True, text=True, check=True)

    return [[np.array(stroke) for stroke in strokes] for strokes in json.loads(answer.stdout)]


SHAPES = {"underline": line((0, 0), (55, 0)), "circle": ellipse(24, 24), "ring": ellipse(36, 14), "arrow": arrow(), "box": box(34, 18), "spiral": spiral(), "squiggle": squiggle()}

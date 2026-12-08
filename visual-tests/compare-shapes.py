"""Draws quick marks on a page as plain lines, for a blind test between two versions of the hand.

    uv run --no-project --with numpy,pillow python compare-shapes.py <round> [looseness] [src folder of another version]
The pictures go to rounds/<round>: single marks at double size, marked-up paragraphs at life size. Looseness 0 follows each curve exactly.
"""

import sys

import numpy as np
from marks import HERE, SHAPES, box, ellipse, line, perform
from PIL import Image, ImageDraw, ImageFont

LINE_MM = 0.5
FONT = "/System/Library/Fonts/Supplemental/Georgia.ttf"
PICTURE_MM = (82, 32)
PARAGRAPHS = [
    ["The committee will meet again in the", "spring, once the final costs are known.", "Until then, nothing should be ordered", "without written approval from the chair."],
    ["Most of the delay came from one part,", "which was redesigned twice before the", "supplier could make it. The new version", "has passed every test so far."],
]


class Page:
    """Typeset text whose words can be found in millimetres, with y pointing up."""

    def __init__(self, lines, letter_mm=3.3, spacing_mm=6.6):
        self.lines, self.letter_mm, self.spacing_mm = lines, letter_mm, spacing_mm
        self.font = ImageFont.truetype(FONT, 400)
        widest = max(self.measure(text) for text in lines)
        self.left = (PICTURE_MM[0] - widest) / 2
        self.top = -(PICTURE_MM[1] - spacing_mm * (len(lines) - 1) - letter_mm) / 2 - letter_mm * 0.8 + 0.8

    def measure(self, text):
        return self.font.getlength(text) / 400 * self.letter_mm

    def find(self, words):
        number = next(index for index, text in enumerate(self.lines) if words in text)
        left = self.left + self.measure(self.lines[number].split(words)[0])

        return left, left + self.measure(words), self.top - number * self.spacing_mm

    def draw(self, pencil, scale):
        font = ImageFont.truetype(FONT, round(self.letter_mm * scale))

        for number, text in enumerate(self.lines):
            pencil.text((self.left * scale, -(self.top - number * self.spacing_mm) * scale), text, font=font, fill=70, anchor="ls")


def move(shape, x, y):
    return [[[point[0] + x, point[1] + y, point[2]] for point in stroke] for stroke in shape]


def centre(shape):
    points = np.array([point[:2] for stroke in shape for point in stroke])
    middle = (points.min(0) + points.max(0)) / 2

    return move(shape, PICTURE_MM[0] / 2 - middle[0], -PICTURE_MM[1] / 2 - middle[1])


def underline(page, words):
    left, right, baseline = page.find(words)

    return line((left - 0.5, baseline - 1.4), (right + 0.5, baseline - 1.4))


def ring(page, words):
    left, right, baseline = page.find(words)

    return move(ellipse(right - left + 7, 7), (left + right) / 2, baseline + 0.8)


def frame(page, words):
    left, right, baseline = page.find(words)

    return move(box(right - left + 3, 6), left - 1.5, baseline + 4)


def choose_shots():
    short = Page(["Send the signed copy by Friday."], 5)
    long = Page(["Please send the signed copy back to us", "before the end of the week."], 4.2, 8)
    first, second = (Page(lines) for lines in PARAGRAPHS)

    return {
        "underline": (short, [underline(short, "signed copy")], 50),
        "ring": (short, [ring(short, "Friday")], 50),
        "box": (short, [frame(short, "signed copy")], 50),
        "long-underline": (long, [underline(long, "Please send the signed copy back to us")], 100),
        "big-ring": (second, [centre(ellipse(76, 28))], 100),
        "circle": (None, [centre(SHAPES["circle"])], 50),
        "arrow": (None, [centre(SHAPES["arrow"])], 50),
        "spiral": (None, [centre(SHAPES["spiral"])], 50),
        "squiggle": (None, [centre(SHAPES["squiggle"])], 50),
        "page-1": (first, [ring(first, "spring"), underline(first, "nothing should be ordered"), frame(first, "the chair")], 100),
        "page-2": (second, [underline(second, "one part"), ring(second, "twice"), underline(second, "passed every test")], 100),
    }


def draw(page, strokes, microns_per_pixel, path):
    size = [round(side * 1000 / microns_per_pixel) for side in PICTURE_MM]
    scale = 4 * 1000 / microns_per_pixel
    radius = LINE_MM / 2 * scale
    paper = Image.new("L", [4 * side for side in size], 250)
    pencil = ImageDraw.Draw(paper)

    if page:
        page.draw(pencil, scale)

    for millimetre in range(11):
        x, height = (3 + millimetre) * scale, (2 if millimetre % 5 == 0 else 1.2) * scale
        pencil.line([(x, paper.height - height), (x, paper.height)], fill=120, width=round(0.1 * scale))

    picture = paper.convert("RGB")
    pencil = ImageDraw.Draw(picture)

    for stroke in strokes:
        points = [(x * scale, -y * scale) for x, y in stroke]
        pencil.line(points, fill=(24, 52, 140), width=round(2 * radius))

        for x, y in points:
            pencil.ellipse([x - radius, y - radius, x + radius, y + radius], fill=(24, 52, 140))

    path.parent.mkdir(parents=True, exist_ok=True)
    picture.resize(size, Image.LANCZOS).save(path)


round_name = sys.argv[1]
looseness = float(sys.argv[2]) if len(sys.argv) > 2 else 0.8
source = sys.argv[3] if len(sys.argv) > 3 else None

for number, (name, (page, marks, microns_per_pixel)) in enumerate(choose_shots().items()):
    # One seed for each mark, fixed before seeing any picture.
    requests = [{"shape": mark, "looseness": looseness, "seed": 500 + 10 * number + index} for index, mark in enumerate(marks)]
    drawn = perform(requests, source)
    draw(page, [stroke for strokes in drawn for stroke in strokes], microns_per_pixel, HERE / "rounds" / round_name / f"reading-{name}.png")

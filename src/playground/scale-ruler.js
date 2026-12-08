import { toLinearColor } from "../simulation/ink-properties.js";

const LONGEST_PIXELS = 110;
/** Share of light a sheet gives back, below which black marks are hard to see on it. */
const DARK_PAPER = 0.18;

function isDark(color) {
  const [red, green, blue] = toLinearColor(color);

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < DARK_PAPER;
}

/** The longest 1, 2 or 5 times a power of ten that fits, and how many parts its marks split it into. */
function chooseLength(longest) {
  const power = 10 ** Math.floor(Math.log10(longest));

  if (longest >= power * 5) {
    return { length: power * 5, parts: 5 };
  }

  return longest >= power * 2 ? { length: power * 2, parts: 4 } : { length: power, parts: 5 };
}

/** Shows how long a round number of millimetres is on the sheet as it is zoomed now. */
export class ScaleRuler {
  constructor(element) {
    this.element = element;
    this.label = element.querySelector("span");
    this.marks = element.querySelector("i");
    this.shownFor = 0;
    this.shownOn = "";
  }

  update({ canvas, page, shownView, settings, overWebPage }) {
    const background = overWebPage ? "#ffffff" : settings.paperColor;

    if (background !== this.shownOn) {
      this.element.classList.toggle("on-dark", isDark(background));
      this.shownOn = background;
    }

    const pixelsPerMillimetre = (canvas.clientWidth * shownView.zoom) / page.width;

    if (!pixelsPerMillimetre || Math.abs(pixelsPerMillimetre / this.shownFor - 1) < 1e-3) {
      return;
    }

    const { length, parts } = chooseLength(LONGEST_PIXELS / pixelsPerMillimetre);

    this.label.textContent = `${Number(length.toPrecision(1))} mm`;
    this.marks.style.width = `${length * pixelsPerMillimetre}px`;
    this.marks.style.setProperty("--parts", parts);
    this.shownFor = pixelsPerMillimetre;
  }
}

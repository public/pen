/** The tools beside the paper, each shown by the line it makes with the ink and nib it holds now. */
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { TOOLS } from "./tools.js";

/** A slider moves often, and a sample takes a moment to draw. */
const REDRAW_AFTER_MS = 120;

function paint(sample, values, seed) {
  const { surface, dataUrl } = drawPenPresetPreview({ ...DEFAULT_SETTINGS, ...values }, seed);

  sample.style.backgroundColor = surface;
  sample.style.backgroundImage = `url("${dataUrl}")`;
}

/** `chips` also show the line of the tool in use: the tab that stands in for the rail while it is away, and the one of a phone. */
export function createToolRail({ element, chips, memory, settings, onPick }) {
  const buttons = new Map();
  let current = null;
  let timer = 0;

  function createSample(id) {
    const sample = document.createElement("i");

    sample.className = "tool-sample";
    sample.dataset.tool = id;

    return sample;
  }

  for (const [index, { id, label }] of TOOLS.entries()) {
    const button = document.createElement("button");
    const sample = createSample(id);
    const name = document.createElement("span");

    button.type = "button";
    button.className = "tool";
    button.title = label;
    name.textContent = label;
    button.append(sample, name);
    button.addEventListener("click", () => onPick(id));
    element.append(button);
    buttons.set(id, { button, sample, seed: index + 1 });

    if (id !== "handwriting") {
      paint(sample, memory.recall(id), index + 1);
    }
  }

  const chipSamples = chips.map((chip) => {
    const sample = createSample("");

    chip.append(sample);

    return sample;
  });

  function repaint() {
    const { sample, seed } = buttons.get(current);

    if (current !== "handwriting") {
      paint(sample, settings, seed);
    }

    for (const chipSample of chipSamples) {
      chipSample.dataset.tool = current;
      chipSample.style.cssText = sample.style.cssText;
    }
  }

  return {
    /** Shows which tool is in use, with the line it makes now. */
    refresh(id) {
      if (id !== current) {
        buttons.get(current)?.button.setAttribute("aria-pressed", "false");
        current = id;

        for (const [other, { button }] of buttons) {
          button.setAttribute("aria-pressed", String(other === id));
        }

        const { button } = buttons.get(id);

        button.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        chips[0].setAttribute("aria-label", `${TOOLS.find((tool) => tool.id === id).title} in use. Show tools`);
      }

      clearTimeout(timer);
      timer = setTimeout(repaint, REDRAW_AFTER_MS);
    },
  };
}

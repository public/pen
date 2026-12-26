/** The tools beside the paper, each shown by the line it makes with the ink and nib it holds now. */
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { TOOLS, findRailId, findToolById } from "./tools.js";

/** A slider moves often, and a sample takes a moment to draw. */
const REDRAW_AFTER_MS = 120;

function paint(sample, values, seed) {
  const { surface, dataUrl } = drawPenPresetPreview({ ...DEFAULT_SETTINGS, ...values }, seed);

  sample.style.backgroundColor = surface;
  sample.style.backgroundImage = `url("${dataUrl}")`;
}

/** A tool that is kept with another has no button, and lights up the other's. `chips` also show the line of the tool in use: the tab that stands in for the rail while it is away, and the one of a phone. */
export function createToolRail({ element, chips, memory, settings, fan, hasPresets, onPick }) {
  const buttons = new Map();
  let current = null;
  let currentTool = null;
  let timer = 0;

  function createSample(id) {
    const sample = document.createElement("i");

    sample.className = "tool-sample";
    sample.dataset.tool = id;

    return sample;
  }

  for (const [index, { id, label, title }] of TOOLS.entries()) {
    if (findRailId(id) !== id) {
      continue;
    }

    const button = document.createElement("button");
    const sample = createSample(id);
    const name = document.createElement("span");

    button.type = "button";
    button.className = "tool";
    name.textContent = label;
    button.append(sample, name);
    fan.connect(button, id, { onClick: () => onPick(id, button) });
    element.append(button);
    buttons.set(id, { button, title, sample, seed: index + 1 });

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
    const isOnRail = currentTool === current;

    if (current !== "handwriting" && isOnRail) {
      paint(sample, settings, seed);
    }

    for (const chipSample of chipSamples) {
      chipSample.dataset.tool = currentTool;
      chipSample.style.cssText = sample.style.cssText;

      if (!isOnRail) {
        paint(chipSample, settings, seed);
      }
    }
  }

  return {
    /** Shows which tool is in use, with the line it makes now. */
    refresh(toolId) {
      const id = findRailId(toolId);

      for (const [other, { button, title }] of buttons) {
        const more = hasPresets(other);

        button.classList.toggle("has-presets", more);
        button.title = more ? `${title}. Hold for presets` : title;
        button.setAttribute("aria-haspopup", more ? "menu" : "false");
      }

      if (toolId !== currentTool) {
        buttons.get(current)?.button.setAttribute("aria-pressed", "false");
        current = id;
        currentTool = toolId;

        for (const [other, { button }] of buttons) {
          button.setAttribute("aria-pressed", String(other === id));
        }

        const { button } = buttons.get(id);

        button.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        chips[0].setAttribute("aria-label", `${findToolById(toolId).title} in use. Show tools`);
      }

      clearTimeout(timer);
      timer = setTimeout(repaint, REDRAW_AFTER_MS);
    },
  };
}

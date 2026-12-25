/** Click a pen(…) in a sketch: a tooltip draws a line with it, and with the other kinds of pen, any of which can take its place. */
import { findPenCallAt, listPensOf } from "./pen-calls.js";
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { dressPen, PEN_CHOICES } from "./plot-pens.js";

const MOST_SAMPLES = 6;
const GAP_PX = 10;
/** What a kind is called in a sketch, where that is not its name in Pen. */
const WORDS = { "fountain-pen": "fountain", "embossing-tool": "embossing" };

export function penOfWord(word) {
  const id = Object.keys(WORDS).find((key) => WORDS[key] === word) ?? word;

  return PEN_CHOICES.some((choice) => choice.id === id) ? id : null;
}

function createSample(pen) {
  const { surface, dataUrl } = drawPenPresetPreview(pen);
  const sample = document.createElement("i");

  sample.className = "tool-sample";
  sample.style.backgroundColor = surface;
  sample.style.backgroundImage = `url("${dataUrl}")`;

  return sample;
}

/**
 * `readRun` gives the pens of the last run as the sketch gave them (`raw`) and with all their settings (`dressed`), and which call
 * took up which (`taken`).
 */
export function connectPenTooltip(editor, { element, readRun, findColour }) {
  const samples = element.querySelector("[data-samples]");
  const kinds = element.querySelector("[data-kinds]");
  const colour = element.querySelector('input[type="color"]');
  /** Where the call that is shown starts. Only what is after it changes when its pen does. */
  let start = -1;

  function change(part, text) {
    const call = findPenCallAt(editor.value, start);

    if (call?.[part]) {
      editor.replace(call[part].start, call[part].end, text);
      show();
    }
  }

  function show() {
    const call = findPenCallAt(editor.value, start);

    if (!call) {
      hide();
      return;
    }

    const { raw, dressed, taken } = readRun();
    const used = listPensOf(call, taken);
    // What is written wins over the last run, which may be from before the change.
    const written = { ...(call.kind && penOfWord(call.kind.text) && { pen: penOfWord(call.kind.text) }), ...(call.color && findColour(call.color.text) && { inkColor: findColour(call.color.text) }) };
    const give = (index) => ({ ...raw[index], inkColor: dressed[index].inkColor, ...(raw[index].sheenColor && { sheenColor: dressed[index].sheenColor }), ...written });
    const pens = used.filter((index) => raw[index] && dressed[index]).map(give);

    if (pens.length === 0) {
      pens.push({ pen: "fountain-pen", ...written });
    }

    samples.replaceChildren(...pens.slice(0, MOST_SAMPLES).map((pen) => createSample(dressPen(pen))));
    samples.dataset.more = pens.length > MOST_SAMPLES ? `and ${pens.length - MOST_SAMPLES} more` : "";
    kinds.hidden = !call.kind;
    kinds.replaceChildren(...(call.kind ? PEN_CHOICES : []).map(({ id, label }) => {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "tool";
      button.setAttribute("aria-pressed", String(id === pens[0].pen));
      button.append(createSample(dressPen({ ...pens[0], pen: id })), label);
      button.addEventListener("click", () => change("kind", WORDS[id] ?? id));

      return button;
    }));
    colour.closest("label").hidden = !call.color;

    if (document.activeElement !== colour) {
      colour.value = dressPen(pens[0]).inkColor;
    }
  }

  function hide() {
    if (element.matches(":popover-open")) {
      element.hidePopover();
    }
  }

  colour.addEventListener("input", () => change("color", colour.value));
  editor.field.addEventListener("click", ({ clientX, clientY }) => {
    const { selectionStart, selectionEnd } = editor.field;
    const call = selectionStart === selectionEnd ? findPenCallAt(editor.value, selectionStart) : null;

    if (!call) {
      return;
    }

    start = call.start;
    show();
    element.showPopover();

    const { width, height } = element.getBoundingClientRect();
    const below = clientY + GAP_PX * 2;

    element.style.left = `${Math.max(GAP_PX, Math.min(clientX - GAP_PX * 2, innerWidth - width - GAP_PX))}px`;
    element.style.top = `${below + height + GAP_PX <= innerHeight ? below : Math.max(GAP_PX, clientY - GAP_PX * 2 - height)}px`;
  });
  // Whoever goes on typing has seen it. Escape closes it by itself, and would close the whole screen if it was gone already.
  editor.field.addEventListener("keydown", ({ key }) => key !== "Escape" && hide());

  return {
    hide,
    refresh() {
      if (element.matches(":popover-open")) {
        show();
      }
    },
  };
}

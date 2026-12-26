/** Click a pen(…) in a sketch: a tooltip draws a line with it, and with the other kinds of pen, any of which can take its place. */
import { findPenCallAt, listPensOf, rewritePenCall, wordOfKind } from "./pen-calls.js";
import { openPenEditor } from "./pen-editor.js";
import { drawPenPresetPreview } from "./pen-preset-preview.js";
import { isWetKind } from "../plotter/plot.js";
import { dressPen, SKETCH_CHOICES } from "./plot-pens.js";

const MOST_SAMPLES = 6;
const GAP_PX = 10;

/** Shows a small window beside a click, where there is room for it. */
export function showTooltipAt(element, x, y) {
  element.showPopover();

  const { width, height } = element.getBoundingClientRect();
  const below = y + GAP_PX * 2;

  element.style.left = `${Math.max(GAP_PX, Math.min(x - GAP_PX * 2, innerWidth - width - GAP_PX))}px`;
  element.style.top = `${below + height + GAP_PX <= innerHeight ? below : Math.max(GAP_PX, y - GAP_PX * 2 - height)}px`;
}

export function penOfWord(word) {
  return SKETCH_CHOICES.find(({ id }) => id === word || wordOfKind(id) === word)?.id ?? null;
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
export function connectPenTooltip(editor, { element, setup, readRun, findColour }) {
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

  /** The pens this call made, as the sketch gave them. */
  function listPens(call) {
    const { raw, dressed, taken } = readRun();
    const used = listPensOf(call, taken);
    // What is written wins over the last run, which may be from before the change.
    const written = { ...(call.kind && penOfWord(call.kind.text) && { pen: penOfWord(call.kind.text) }), ...(call.color && findColour(call.color.text) && { inkColor: findColour(call.color.text) }) };
    const give = (index) => ({ ...raw[index], inkColor: dressed[index].inkColor, ...Object.fromEntries(["sheenColor", "thickColor"].filter((key) => raw[index][key]).map((key) => [key, dressed[index][key]])), ...written });
    const pens = used.filter((index) => raw[index] && dressed[index]).map(give);

    if (pens.length === 0) {
      pens.push({ pen: "fountain-pen", ...written });
    }

    return pens;
  }

  function show() {
    const call = findPenCallAt(editor.value, start);

    if (!call) {
      hide();
      return;
    }

    const pens = listPens(call);

    samples.replaceChildren(...pens.slice(0, MOST_SAMPLES).map((pen) => createSample(dressPen(pen))));
    samples.dataset.more = pens.length > MOST_SAMPLES ? `and ${pens.length - MOST_SAMPLES} more` : "";
    kinds.hidden = !call.kind;
    kinds.replaceChildren(...(call.kind ? SKETCH_CHOICES : []).map(({ id, label }) => {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "tool";
      button.setAttribute("aria-pressed", String(id === pens[0].pen));
      button.append(createSample(dressPen({ ...pens[0], pen: id })), label);
      button.addEventListener("click", () => change("kind", wordOfKind(id)));

      return button;
    }));
    colour.closest("label").hidden = !call.color || isWetKind(pens[0].pen) || pens[0].pen === "pencil";

    if (document.activeElement !== colour) {
      colour.value = dressPen(pens[0]).inkColor;
    }
  }

  function hide() {
    if (element.matches(":popover-open")) {
      element.hidePopover();
    }
  }

  element.querySelector("[data-all]").addEventListener("click", () => {
    const call = findPenCallAt(editor.value, start);

    hide();

    if (call) {
      openPenEditor(setup, {
        call,
        pens: listPens(call),
        look: readRun().look,
        createSample,
        onDone(wanted) {
          const edit = rewritePenCall(editor.value, call.start, wanted);

          if (edit) {
            editor.replace(edit.start, edit.end, edit.text);
          }

          editor.field.focus();
        },
      });
    }
  });
  colour.addEventListener("input", () => change("color", colour.value));
  editor.field.addEventListener("click", ({ clientX, clientY }) => {
    const { selectionStart, selectionEnd } = editor.field;
    const call = selectionStart === selectionEnd ? findPenCallAt(editor.value, selectionStart) : null;

    if (!call) {
      return;
    }

    start = call.start;
    show();
    showTooltipAt(element, clientX, clientY);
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

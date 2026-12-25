/** Click a seed(…) in a sketch: a small window with a button that gives it another number, and so another drawing. */
import { findSeedCallAt, reseed } from "./pen-calls.js";
import { showTooltipAt } from "./pen-tooltip.js";

const HIGHEST_SEED = 9999;

/** Short enough to read out or write down, and never the one there is. */
export function chooseSeed(now, random = Math.random) {
  const chosen = 1 + Math.floor(random() * HIGHEST_SEED);

  return chosen === Number(now) ? (chosen % HIGHEST_SEED) + 1 : chosen;
}

export function connectSeedTooltip(editor, { element }) {
  let start = -1;

  function hide() {
    if (element.matches(":popover-open")) {
      element.hidePopover();
    }
  }

  element.querySelector("button").addEventListener("click", () => {
    const call = findSeedCallAt(editor.value, start);

    if (!call) {
      hide();
      return;
    }

    const { start: from, end, text } = reseed(call, chooseSeed(call.text));

    editor.replace(from, end, text);
  });
  editor.field.addEventListener("click", ({ clientX, clientY }) => {
    const { selectionStart, selectionEnd } = editor.field;
    const call = selectionStart === selectionEnd ? findSeedCallAt(editor.value, selectionStart) : null;

    if (call) {
      start = call.start;
      showTooltipAt(element, clientX, clientY);
    }
  });
  editor.field.addEventListener("keydown", ({ key }) => key !== "Escape" && hide());

  return { hide };
}

// Writing on sheets held up to the light, close up and at twice life size.
// Usage in the page: (await import("/visual-tests/versions/paper-light/visual-tests/capture-backlit.js")).captureBacklit("backlit-before")

import { keepOwnSettings, renderHandwriting, renderShot, waitForRoom } from "./capture.js";
import { drawRuler } from "./ruler.js";

const RECEIVER = "http://localhost:4748";
const HELD_UP = { backlight: 1, brightness: 0.08, fill: 0.2 };
const LIT_FROM_BOTH_SIDES = { backlight: 0.4, brightness: 0.45, fill: 0.5 };

function renderClose(shot, light) {
  const picture = renderShot(shot, light);
  const { page, canvas, shownView } = window.penPlayground.playground;

  return drawRuler(picture, (canvas.width * shownView.zoom) / page.width);
}

const PICTURES = {
  "royal-blue": () => renderClose("royal-blue-dry", HELD_UP),
  "royal-blue-both-sides": () => renderClose("royal-blue-dry", LIT_FROM_BOTH_SIDES),
  burgundy: () => renderClose("burgundy-dry", HELD_UP),
  laid: () => renderClose("backlit-laid", HELD_UP),
  notepad: () => renderClose("backlit-notepad", HELD_UP),
  "reading-royal-blue": () => renderHandwriting("royal-blue-dry", "double", HELD_UP),
  "reading-laid": () => renderHandwriting("backlit-laid", "double", HELD_UP),
  "reading-notepad": () => renderHandwriting("backlit-notepad", "double", HELD_UP),
};

export async function captureBacklit(round) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const [name, render] of Object.entries(PICTURES)) {
    const picture = render();
    const blob = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95));
    const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${name}`, { method: "POST", body: blob });

    report.push(`${name}: ${ok ? "saved" : "NOT SAVED"} ${picture.width}x${picture.height}`);
  }

  keepOwnSettings(ownSettings);
  report.push(`GL error ${window.penPlayground.playground.gl.getError()}`);

  return report.join("\n");
}

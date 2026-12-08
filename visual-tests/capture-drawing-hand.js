// The same drawing with one thing about the hand changed: where it aims, how it presses, how steadily it moves or how it lifts.
// Usage in the page: (await import("./visual-tests/capture-drawing-hand.js")).captureDrawingHand("drawing-hand-2")

import { filmClip, keepOwnSettings, renderHandwriting, waitForRoom } from "./capture.js";

const RECEIVER = "http://localhost:4748";
const { playground } = window.penPlayground;
const { findExample } = await import(new URL("src/examples.js", document.baseURI));
const { DrawnLines } = await import(new URL("src/drawn-lines.js", document.baseURI));
const aimAtInk = DrawnLines.prototype.aimAtInk;

// The hand as it was voted on. Lift and pressure lost, so they are now off by default.
const NEW = { drawingFluency: 0.6, drawingLift: 0.7, drawingBuildUp: 1, drawingDownstrokes: 0 };
const OLD = {
  aim: { aims: false },
  press: { drawingBuildUp: 0, drawingDownstrokes: 0.8 },
  speed: { drawingFluency: 0.42 },
  lift: { drawingLift: 0 },
};

const SHOTS = {
  "reading-aim-nautilus": { change: "aim", sketch: "nautilus" },
  "reading-aim-sphere": { change: "aim", sketch: "sphere" },
  "reading-aim-cat": { change: "aim", sketch: "cat" },
  "reading-aim-butterfly": { change: "aim", sketch: "butterfly" },
  "reading-press-sprig": { change: "press", sketch: "sprig", extra: { flex: 0.6 } },
  "reading-press-sphere": { change: "press", sketch: "sphere" },
  "reading-press-face": { change: "press", sketch: "face", extra: { flex: 0.6 } },
  "reading-press-waves": { change: "press", sketch: "waves" },
  "reading-lift-sprig": { change: "lift", sketch: "sprig" },
  "reading-lift-sphere": { change: "lift", sketch: "sphere" },
  "film-speed-face": { change: "speed", sketch: "face", seconds: 9 },
  "film-speed-boat": { change: "speed", sketch: "boat", seconds: 9 },
  "film-lift-sprig": { change: "lift", sketch: "sprig", seconds: 9 },
  "film-lift-teacup": { change: "lift", sketch: "teacup", seconds: 9 },
};

async function send(kind, round, name, body) {
  const { ok } = await fetch(`${RECEIVER}/${kind}/${round}/${name}`, { method: "POST", body });

  if (!ok) {
    throw new Error(`The receiver did not save ${name}`);
  }
}

export async function captureDrawingHand(round, { only = Object.keys(SHOTS) } = {}) {
  const ownSettings = { ...localStorage };
  const report = [];

  await waitForRoom();

  for (const name of only) {
    const { change, sketch, seconds, size = "drawing", extra = {} } = SHOTS[name];

    for (const side of ["old", "new"]) {
      const { aims = true, ...hand } = side === "old" ? OLD[change] : {};
      const settings = { content: "sketch", sketch, ...findExample(sketch).pen, ...NEW, ...extra, ...hand };

      DrawnLines.prototype.aimAtInk = aims ? aimAtInk : (path) => path;

      if (seconds) {
        await send("clips", `${round}-${side}`, name, filmClip({ look: "Royal blue", changes: { zoom: 1 }, from: 0.2, seconds, middle: { x: 0, y: 0 } }, settings));
      } else {
        const picture = renderHandwriting("scan-cream", size, settings);

        await send("rounds", `${round}-${side}`, name, await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.95)));
      }

      const { drawingLooseness, drawingFluency, drawingLift, drawingBuildUp, drawingDownstrokes, nibWidth, flex } = playground.settings;

      report.push({ name, side, aims, drawingLooseness, drawingFluency, drawingLift, drawingBuildUp, drawingDownstrokes, nibWidth, flex, duration: playground.performance.duration });
    }
  }

  DrawnLines.prototype.aimAtInk = aimAtInk;
  keepOwnSettings(ownSettings);

  return report;
}

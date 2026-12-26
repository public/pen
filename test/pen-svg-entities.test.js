import test from "node:test";
import assert from "node:assert/strict";

import { exportPenSvg, readPenSvg, strokeFromSegments } from "../src/export/pen-svg.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { drawingFromPenSvg } from "../src/playground/svg-import.js";

/* Names and other strings are escaped in the SVG's attributes, and have to come back as they went in. */

const PAGE = { width: 100, height: 50 };
const AWKWARD = `Tom & Jerry's <"best"> &amp;`;

function exported(paper, settings = DEFAULT_SETTINGS) {
  const stroke = strokeFromSegments({ settings, segments: [{ at: 0, seconds: 0.1, from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, pressure: 0.5 }] });

  return exportPenSvg({ strokes: [stroke], page: PAGE, paper });
}

test("strings with XML's special characters come back unchanged", () => {
  const svg = exported({ preset: AWKWARD, colour: AWKWARD, values: {} }, { ...DEFAULT_SETTINGS, inkColor: AWKWARD, sheenColor: AWKWARD });
  const read = readPenSvg(svg);

  assert.equal(read.paper.preset, AWKWARD);
  assert.equal(read.paper.colour, AWKWARD);
  assert.equal(read.tools[0].ink, AWKWARD);
  assert.equal(read.tools[0].inkColor, AWKWARD);
  assert.equal(read.tools[0].sheenColor, AWKWARD);
  assert.equal(read.strokes[0].ink, AWKWARD);

  const drawing = drawingFromPenSvg(svg);

  assert.equal(drawing.settings.paperColor, AWKWARD);
  assert.equal(drawing.settings.inkColor, AWKWARD);
  assert.equal(drawing.settings.sheenColor, AWKWARD);
});

test("entities are decoded once, and numeric references too", () => {
  const read = (preset) => readPenSvg(`<pen:paper preset="${preset}" colour=""/>`).paper.preset;

  assert.equal(read("&amp;lt;"), "&lt;");
  assert.equal(read("&#38;&#x26;&#x1F58B;"), "&&\u{1F58B}");
  assert.equal(read("&nbsp; &#1114112;"), "&nbsp; &#1114112;");
});

test("a custom paper with & in its name is found again when the SVG is opened", (t) => {
  const stored = JSON.stringify([{ name: "Rag & bone", values: { absorbency: 0.77 } }]);
  const before = ["window", "localStorage"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);

  t.after(() => {
    for (const [key, descriptor] of before) {
      delete globalThis[key];

      if (descriptor) {
        Object.defineProperty(globalThis, key, descriptor);
      }
    }
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => stored } });

  const drawing = drawingFromPenSvg(exported({ preset: "Rag & bone", colour: "#ffffff", values: {} }));

  assert.equal(drawing.settings.absorbency, 0.77);
});

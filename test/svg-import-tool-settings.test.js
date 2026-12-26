import test from "node:test";
import assert from "node:assert/strict";

import { TOOL_SETTING_KEYS, exportPenSvg, strokeFromSegments } from "../src/export/pen-svg.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { updateOlderDrawing } from "../src/playground/older-highlighter.js";
import { drawingFromPenSvg } from "../src/playground/svg-import.js";
import { HIGHLIGHTER_TIP } from "../src/simulation/felt-nib.js";

/* A hand-edited or broken file must not set anything but the pen's own settings, each with its own type. */

const PAGE = { width: 100, height: 50 };
const PAPER = { preset: "", colour: "#ffffff", values: {} };

function exported(settings = DEFAULT_SETTINGS) {
  const stroke = strokeFromSegments({ settings, segments: [{ at: 0, seconds: 0.1, from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, pressure: 0.5 }] });

  return exportPenSvg({ strokes: [stroke], page: PAGE, paper: PAPER });
}

/** The exported file with attributes of its tool replaced or added. */
function edited(svg, attributes) {
  return svg.replace(/<pen:tool\b[^>]*\/>/, (tag) => {
    let result = tag;

    for (const [name, value] of Object.entries(attributes)) {
      result = `${result.replace(new RegExp(` ${name}="[^"]*"`), "").slice(0, -2)} ${name}="${value}"/>`;
    }

    return result;
  });
}

function openedTool(svg) {
  const drawing = drawingFromPenSvg(svg);

  return { settings: drawing.settings, tool: drawing.performance.tools[0].tool };
}

test("attributes the exporter does not write reach neither the settings nor the tool", () => {
  const attributes = { content: "script", undoBuffer: "99999", renderer: "nonsense", quality: "low", zoom: "7" };
  const { settings, tool } = openedTool(edited(exported(), attributes));

  for (const key of Object.keys(attributes)) {
    assert.equal(settings[key], key === "content" ? "freehand" : DEFAULT_SETTINGS[key], key);
    assert.ok(!Object.hasOwn(tool, key), key);
  }
});

test("a tool setting of the wrong type falls back to the default", () => {
  const { settings, tool } = openedTool(edited(exported(), { nibWidth: "wide", flow: "Infinity", thickColor: "5" }));

  for (const key of ["nibWidth", "flow", "thickColor"]) {
    assert.equal(settings[key], DEFAULT_SETTINGS[key], key);
    assert.ok(!Object.hasOwn(tool, key), key);
  }
});

test("an unknown pen name falls back to the default pen", () => {
  for (const name of ["not a pen!", "constructor", "7"]) {
    const { settings, tool } = openedTool(edited(exported(), { medium: name, pen: name }));

    assert.equal(tool.pen, DEFAULT_SETTINGS.pen, name);
    assert.equal(settings.pen, DEFAULT_SETTINGS.pen, name);
  }
});

test("an unknown medium leaves a known pen as named", () => {
  const { settings } = openedTool(edited(exported(), { medium: "not a pen!", pen: "rollerball" }));

  assert.equal(settings.pen, "rollerball");
});

test("every tool setting the exporter writes comes back as it was", () => {
  // Each one differs from its default, so a dropped key cannot pass for a kept one.
  const written = Object.fromEntries(TOOL_SETTING_KEYS.map((key) => {
    const value = DEFAULT_SETTINGS[key];

    return [key, { lead: "4B", wax: "school" }[key] ?? (typeof value === "number" ? (value === 0.5 ? 0.25 : 0.5) : "#123456")];
  }));

  written.pen = "rollerball";

  const { settings, tool } = openedTool(exported({ ...DEFAULT_SETTINGS, ...written }));

  for (const key of TOOL_SETTING_KEYS) {
    assert.equal(tool[key], written[key], key);
    assert.equal(settings[key], written[key], key);
  }
});

// Neither is the default, nor what an older file is given.
const HELD = { ...DEFAULT_SETTINGS, corners: 0.4, tipThickness: 0.7 };

/** The nib as the page has it once the file is open, after it has named the nibs of older drawings. */
function openedNib(svg) {
  const drawing = updateOlderDrawing(drawingFromPenSvg(svg, HELD));

  return [drawing.settings, drawing.performance.tools[0].tool].map(({ corners, tipThickness, nibAngle }) => ({ corners, tipThickness, nibAngle }));
}

const without = (svg, ...names) => names.reduce((result, name) => result.replace(new RegExp(` ${name}="[^"]*"`), ""), svg);

test("an unusable nib shape keeps the current one", () => {
  const svg = exported({ ...DEFAULT_SETTINGS, corners: 0.2, tipThickness: 0.3, nibAngle: 40 });
  const cases = [
    [{ corners: "x" }, { corners: 0.4, tipThickness: 0.3 }],
    [{ tipThickness: "x" }, { corners: 0.2, tipThickness: 0.7 }],
    [{ corners: "x", tipThickness: "x" }, { corners: 0.4, tipThickness: 0.7 }],
  ];

  for (const [bad, expected] of cases) {
    for (const nib of openedNib(edited(svg, bad))) {
      assert.deepEqual(nib, { ...expected, nibAngle: 40 }, JSON.stringify(bad));
    }
  }
});

test("of a missing and an unusable nib shape, only the missing one gets the older file's value", () => {
  const svg = exported({ ...DEFAULT_SETTINGS, nibAngle: 40 });

  for (const nib of openedNib(edited(without(svg, "corners"), { tipThickness: "x" }))) {
    assert.deepEqual(nib, { corners: 0, tipThickness: 0.7, nibAngle: 40 });
  }

  for (const nib of openedNib(edited(without(svg, "tipThickness"), { corners: "x" }))) {
    assert.deepEqual(nib, { corners: 0.4, tipThickness: 1, nibAngle: 40 });
  }
});

test("an unusable tip thickness leaves a highlighter its nib angle", () => {
  const svg = exported({ ...DEFAULT_SETTINGS, pen: "highlighter", nibAngle: 40 });

  for (const nib of openedNib(edited(svg, { tipThickness: "x" }))) {
    assert.equal(nib.nibAngle, 40);
    assert.equal(nib.tipThickness, 0.7);
  }
});

test("an older file without the nib shapes still gets the older values", () => {
  const svg = without(exported({ ...DEFAULT_SETTINGS, pen: "highlighter" }), "corners", "tipThickness", "nibAngle");

  for (const nib of openedNib(svg)) {
    assert.deepEqual(nib, { corners: 0, ...HIGHLIGHTER_TIP });
  }
});

test("a lead or wax there is not is dropped", () => {
  const held = { ...DEFAULT_SETTINGS, lead: "4B", wax: "school" };

  for (const name of ["zz", "__proto__", "constructor"]) {
    const { settings, performance } = drawingFromPenSvg(edited(exported(), { lead: name, wax: name }), held);

    assert.equal(settings.lead, "4B", name);
    assert.equal(settings.wax, "school", name);
    assert.ok(!Object.hasOwn(performance.tools[0].tool, "lead"), name);
    assert.ok(!Object.hasOwn(performance.tools[0].tool, "wax"), name);
  }
});

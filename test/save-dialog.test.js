import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { readPenSvg } from "../src/export/pen-svg.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";
import { QUALITY_LEVELS } from "../src/presets/quality-levels.js";
import { connectSaving, describeQuality } from "../src/playground/saving.js";
import { SVG_FILE_NAME, drawingSvg } from "../src/playground/svg-export.js";

/* The SVG download lives in the Save dialog. These tests read the page's markup and drive the dialog's logic
   with a small fake panel, so no browser is needed for either. */

const page = await readFile(new URL("../index.html", import.meta.url), "utf8");

function between(start, end) {
  const from = page.indexOf(start);

  assert.notEqual(from, -1, `${start} is in index.html`);

  const to = page.indexOf(end, from);

  assert.notEqual(to, -1, `${end} follows it`);

  return page.slice(from, to);
}

/** A performance of one short pen-down run, with nothing else: what both renderers keep. */
function fakePerformance() {
  const count = 60;

  return {
    x: Float32Array.from({ length: count }, (_, index) => index / 10),
    y: Float32Array.from({ length: count }, (_, index) => Math.sin(index / 10)),
    // In the air either side, then on the paper for the middle of the run.
    height: Float32Array.from({ length: count }, (_, index) => (index < 5 || index > 45 ? 10 : 0)),
    pressure: Float32Array.from({ length: count }, () => 0.5),
    turn: Float32Array.from({ length: count }, () => 0),
    tools: [],
    duration: count / 500,
  };
}

/** What the export needs from a playground, and no simulation, renderer or canvas at all. */
function fakePlayground({ svg = false } = {}) {
  return {
    svg,
    settings: { ...DEFAULT_PARAMETERS },
    page: { width: 132, height: 95 },
    canvas: { clientWidth: 800, clientHeight: 500 },
    qualityName: "high",
    quality: QUALITY_LEVELS.high,
    simulation: svg ? null : { recording: { complete: true } },
    performance: fakePerformance(),
    freehandStrokes: [],
  };
}

function fakeElement(extra = {}) {
  const handlers = new Map();

  return {
    hidden: false,
    textContent: "",
    title: "",
    disabled: false,
    replaceChildren() {},
    addEventListener(type, handler) {
      handlers.set(type, handler);
    },
    emit(type, event) {
      return handlers.get(type)?.(event);
    },
    focus() {},
    append() {},
    ...extra,
  };
}

/** Just enough of the dialog for its logic: the form, the formats, what each of them asks, and the buttons. */
function fakePanel() {
  const formats = Object.fromEntries(["picture", "svg", "g-code", "drawing"].map((format) => [format, fakeElement({ dataset: { format } })]));
  const parts = ["picture drawing", "picture", "svg", "g-code"].map((names) => fakeElement({ dataset: { formats: names } }));
  const qualityLabel = fakeElement();
  const quality = fakeElement({ closest: () => qualityLabel });
  const form = fakeElement({ elements: { quality, size: fakeElement(), paper: fakeElement(), svgFor: fakeElement({ value: "looking" }) } });
  const elements = { form, "[data-quality-note]": fakeElement(), '[type="submit"]': fakeElement(), "[data-back]": fakeElement(), h2: fakeElement(), ".export-formats": fakeElement() };
  const panel = {
    closed: false,
    close() {
      this.closed = true;
    },
    showModal() {},
    querySelector: (selector) => (elements[selector] ??= fakeElement()),
    querySelectorAll: (selector) => ({ "[data-format]": Object.values(formats), "[data-formats]": parts })[selector] ?? [],
  };

  return {
    panel, form, formats, svgFor: form.elements.svgFor, qualityLabel, note: elements["[data-quality-note]"], submit: elements['[type="submit"]'], back: elements["[data-back]"], title: elements.h2, facts: panel.querySelector("[data-g-code-facts]"),
    shown: () => parts.filter(({ hidden }) => !hidden).map(({ dataset }) => dataset.formats),
  };
}

/** Opens the dialog on a page that downloads through the host's own way, and records what it saves. */
async function withDialog(playground, run) {
  const oldWindow = globalThis.window;
  const oldOption = globalThis.Option;
  const saved = [];
  const downloads = {
    save({ filename, data }) {
      saved.push({ filename, data });
    },
  };

  globalThis.window = { top: {}, devicePixelRatio: 2, claude: { use: async () => downloads } };
  // The dialog fills its selects with options; Node has no Option of its own.
  globalThis.Option ??= class {
    constructor(text, value) {
      this.text = text;
      this.value = value;
    }
  };

  try {
    const dom = fakePanel();
    const saveButton = fakeElement();

    const saving = connectSaving(playground, saveButton, dom.panel);
    // The dialog asks the page how it downloads before it decides which ways to offer.
    await new Promise((resolve) => setImmediate(resolve));

    return await run({ ...dom, saving, saveButton, saved });
  } finally {
    globalThis.window = oldWindow;
    globalThis.Option = oldOption;
  }
}

test("Export asks for the format first, and each format has its own settings", () => {
  const dialog = between('<dialog id="save-panel"', "</dialog>");

  assert.deepEqual([...dialog.matchAll(/data-format="([^"]+)"/g)].map(([, format]) => format), ["picture", "svg", "g-code", "drawing"]);
  assert.match(dialog, /<fieldset data-formats="picture drawing" hidden>\s*<label[^>]*>Quality <select name="quality">/);
  assert.match(dialog, /<fieldset data-formats="picture" hidden>[\s\S]*?<select name="size">[\s\S]*?<select name="paper">/);
  assert.match(dialog, /<fieldset data-formats="g-code" hidden>[\s\S]*?data-g-code="machine"/);
});

test("the SVG's note says what the file is, in plain words", () => {
  const note = between('<dialog id="save-panel"', "</dialog>").match(/<p class="note" data-svg-note>([\s\S]*?)<\/p>/)?.[1] ?? "";

  for (const said of ["clean shape", "ink's colour", "browser plays back", "pen's movement", "read back", "texture", "pooling", "drying", "choose the picture"]) {
    assert.ok(note.toLowerCase().includes(said), `the note says "${said}"`);
  }

  for (const jargon of ["metadata", "namespace", "delta"]) {
    assert.ok(!note.toLowerCase().includes(jargon), `the note avoids "${jargon}"`);
  }
});

test("Export goes from the formats to the settings of one, and back, with either renderer", async () => {
  for (const svg of [false, true]) {
    await withDialog(fakePlayground({ svg }), async ({ saveButton, formats, shown, submit, back, title, qualityLabel, note }) => {
      saveButton.emit("click");
      assert.deepEqual([shown(), submit.hidden, back.hidden], [[], true, true]);
      assert.ok(Object.values(formats).every(({ hidden }) => !hidden), `every format is offered with svg=${svg}`);

      formats.picture.emit("click");
      assert.deepEqual([shown(), submit.hidden, submit.textContent, title.textContent], [["picture drawing", "picture"], false, "Save picture", "Export picture"]);

      // Quality is the simulation's detail: the SVG renderer says so instead of offering a choice that does nothing.
      assert.equal(qualityLabel.hidden, svg, `the quality choice ${svg ? "goes" : "stays"} with svg=${svg}`);
      assert.equal(note.textContent, describeQuality({ svg, qualityName: "high", simulation: { recording: { complete: true } } }, "high"));

      back.emit("click");
      assert.deepEqual([shown(), submit.hidden, title.textContent], [[], true, "Export"]);
      formats.drawing.emit("click");
      assert.deepEqual(shown(), ["picture drawing"]);
    });
  }
});

test("the SVG of the sheet can be lines for an AxiDraw", async () => {
  await withDialog(fakePlayground(), async ({ saveButton, formats, svgFor, form, saved }) => {
    svgFor.value = "plotter";
    saveButton.emit("click");
    formats.svg.emit("click");
    await form.emit("submit", { preventDefault() {} });
    assert.equal(saved[0].filename, "Drawing.svg");
    assert.match(await saved[0].data.text(), /width="132mm" height="95mm" viewBox="0 0 132 95"/);
  });
});

test("Export writes G-code of the sheet, and of lines from another screen", async () => {
  await withDialog(fakePlayground(), async ({ saveButton, saving, formats, submit, facts, form, saved }) => {
    saveButton.emit("click");
    formats["g-code"].emit("click");
    assert.equal(facts.textContent, "1 line with one pen, on 132 × 95 mm.");
    await form.emit("submit", { preventDefault() {} });
    assert.equal(saved[0].filename, "Drawing.gcode");
    assert.match(await saved[0].data.text(), /; Paper: 132 x 95 mm\n[\s\S]*G1 X/);

    let said = "";

    saving.exportLines({ plot: { width: 10, height: 10, pens: [{ pen: "gel" }], lines: [{ xs: [1, 2], ys: [1, 2], pen: 0 }] }, name: "My sketch", speed: 10, onSaved: (name) => { said = name; } });
    assert.deepEqual(Object.values(formats).map(({ hidden }) => hidden), [true, false, false, true], "only what lines can become");
    formats["g-code"].emit("click");
    await form.emit("submit", { preventDefault() {} });
    assert.equal(said, "My-sketch.gcode");
    assert.match(await saved[1].data.text(), /F600\n/);
    formats.svg.emit("click");
    await form.emit("submit", { preventDefault() {} });
    assert.equal(said, "My-sketch.svg");
    assert.match(await saved[2].data.text(), /inkscape:label="1 gel/);

    saving.exportLines({ plot: { width: 10, height: 10, pens: [], lines: [] }, name: "Nothing", onSaved() {} });
    formats["g-code"].emit("click");
    assert.equal(submit.disabled, true);
  });
});

test("the Quality note says what the simulation will do, and that it does not apply to the SVG renderer", () => {
  const simulation = { recording: { complete: true } };

  assert.equal(describeQuality({ svg: true, qualityName: "high", simulation }, "high"), "Quality sets how finely the simulation works out the ink. The SVG renderer draws the strokes without it, so Quality does not apply.");
  assert.equal(describeQuality({ svg: false, qualityName: "high", simulation }, "high"), "The ink as it is on the sheet.");
  assert.match(describeQuality({ svg: false, qualityName: "high", simulation }, "ultra"), /finer ink/);
  assert.match(describeQuality({ svg: false, qualityName: "high", simulation: { recording: { complete: false } } }, "ultra"), /only the paper gets finer/);
});

test("the bar has one Export button, which leaves the kinds of file to the dialog", () => {
  const bar = between('<header class="topbar">', "</header>");

  assert.doesNotMatch(page, /id="export-svg"/);
  assert.match(bar, /<button type="button" id="save"[^>]*>Export<\/button>/);
  assert.doesNotMatch(bar.replace(/<svg[\s\S]*?<\/svg>| title="[^"]*"/g, ""), /svg/i);
});

test("a drawing exports as one SVG file from a playground with no ink simulation", async () => {
  const playground = fakePlayground({ svg: true });
  const svg = drawingSvg(playground);

  assert.equal(playground.simulation, null);
  assert.equal(SVG_FILE_NAME, "wet-ink.svg");
  assert.match(svg, /^<svg /);

  // The file reads back: the performance the export used is still in it.
  const read = readPenSvg(svg);

  assert.equal(read.width, playground.page.width);
  assert.equal(read.strokes.length, 1);
  assert.ok(read.strokes[0].samples.x.length > 1);
});

test("the Save dialog downloads the SVG under its own name for the SVG renderer", async () => {
  await withDialog(fakePlayground({ svg: true }), async ({ form, formats, saved, panel, saveButton }) => {
    saveButton.emit("click");
    formats.svg.emit("click");
    await form.emit("submit", { preventDefault() {} });

    assert.equal(panel.closed, true);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].filename, SVG_FILE_NAME);
    assert.equal(saveButton.disabled, false);
    assert.equal(saveButton.textContent, "Saved");

    const svg = await saved[0].data.text();

    assert.match(svg, /^<svg /);
    assert.equal(readPenSvg(svg).strokes.length, 1);
  });
});

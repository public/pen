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
    ...extra,
  };
}

/** Just enough of the dialog for its saving logic: the form, its choices, the three submit buttons and the notes. */
function fakePanel() {
  const fieldset = fakeElement();
  const pictureButton = fakeElement({ value: "picture", closest: () => fieldset });
  const drawingButton = fakeElement({ value: "drawing" });
  const svgButton = fakeElement({ value: "svg" });
  const note = fakeElement();
  const svgNote = fakeElement();
  const qualityLabel = fakeElement();
  const quality = fakeElement({ closest: () => qualityLabel });
  const size = fakeElement();
  const paper = fakeElement();
  const form = fakeElement({ elements: { quality, size, paper } });
  const elements = {
    form,
    "[data-quality-note]": note,
    "[data-svg-note]": svgNote,
    '[value="picture"]': pictureButton,
    '[value="drawing"]': drawingButton,
    '[value="svg"]': svgButton,
  };
  const panel = {
    closed: false,
    close() {
      this.closed = true;
    },
    showModal() {},
    querySelector: (selector) => elements[selector],
  };

  return { panel, form, fieldset, pictureButton, drawingButton, svgButton, note, svgNote, quality, qualityLabel };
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

    connectSaving(playground, saveButton, dom.panel);
    // The dialog asks the page how it downloads before it decides which ways to offer.
    await new Promise((resolve) => setImmediate(resolve));

    return await run({ ...dom, saveButton, saved });
  } finally {
    globalThis.window = oldWindow;
    globalThis.Option = oldOption;
  }
}

test("the SVG download is in the Save dialog, beside the other two ways to save", () => {
  const dialog = between('<dialog id="save-panel"', "</dialog>");

  assert.match(dialog, /<button type="submit" value="picture"[^>]*>Download picture<\/button>/);
  assert.match(dialog, /<button type="submit" value="drawing"[^>]*>Keep drawing<\/button>/);
  assert.match(dialog, /<button type="submit" value="svg"[^>]*>Download SVG<\/button>/);

  // The picture's choices sit in the fieldset named for the picture, with its button; the SVG's button does not.
  const [picture] = dialog.match(/<fieldset>([\s\S]*?)<\/fieldset>/) ?? [];

  assert.ok(picture, "the picture's choices are grouped");
  assert.match(picture, /<legend>Picture<\/legend>/);
  assert.match(picture, /<select name="quality">/);
  assert.match(picture, /<select name="size">/);
  assert.match(picture, /<select name="paper">/);
  assert.match(picture, /value="picture"/);

  const after = dialog.slice(dialog.indexOf("</fieldset>"));

  assert.match(after, /value="svg"/);
  assert.match(after, /value="drawing"/);
});

test("the Save dialog's SVG note says what the file is, in plain words", () => {
  const dialog = between('<dialog id="save-panel"', "</dialog>");
  const note = dialog.match(/<p class="note" data-svg-note>Download SVG saves ([\s\S]*?)<\/p>/)?.[1] ?? "";

  assert.ok(note, "there is a note under the SVG button");

  for (const said of ["clean shape", "ink's colour", "browser plays back", "pen's movement", "read back", "texture", "pooling", "drying", "download the picture"]) {
    assert.ok(note.toLowerCase().includes(said), `the note says "${said}"`);
  }

  for (const jargon of ["metadata", "namespace", "delta"]) {
    assert.ok(!note.toLowerCase().includes(jargon), `the note avoids "${jargon}"`);
  }
});

test("the Save dialog offers the same actions with either renderer", async () => {
  for (const svg of [false, true]) {
    await withDialog(fakePlayground({ svg }), async ({ saveButton, fieldset, drawingButton, svgButton, svgNote, qualityLabel, note }) => {
      saveButton.emit("click");

      // The picture, the SVG and Keep drawing are offered by both renderers.
      assert.equal(fieldset.hidden, false, `the picture is offered with svg=${svg}`);
      assert.equal(drawingButton.hidden, false, `Keep drawing is offered with svg=${svg}`);
      assert.equal(svgButton.hidden, false, `the SVG download is offered with svg=${svg}`);
      assert.equal(svgNote.hidden, false, `the SVG note is shown with svg=${svg}`);

      // Quality is the simulation's detail: the SVG renderer says so instead of offering a choice that does nothing.
      assert.equal(qualityLabel.hidden, svg, `the quality choice ${svg ? "goes" : "stays"} with svg=${svg}`);
      assert.equal(note.textContent, describeQuality({ svg, qualityName: "high", simulation: { recording: { complete: true } } }, "high"));

      if (svg) {
        assert.match(note.textContent, /SVG renderer/);
        assert.match(note.textContent, /does not apply/);
      } else {
        assert.doesNotMatch(note.textContent, /does not apply/);
      }
    });
  }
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
  assert.match(bar, /<button type="button" id="save">Export<\/button>/);
  assert.doesNotMatch(bar.replace(/<svg[\s\S]*?<\/svg>/g, ""), /svg/i);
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
  await withDialog(fakePlayground({ svg: true }), async ({ form, svgButton, saved, panel, saveButton }) => {
    await form.emit("submit", { preventDefault() {}, submitter: svgButton });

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

test("the Save dialog still offers the picture and the kept drawing with the ink simulation", async () => {
  await withDialog(fakePlayground(), async ({ saveButton, fieldset, drawingButton, svgButton }) => {
    saveButton.emit("click");

    assert.equal(fieldset.hidden, false);
    assert.equal(drawingButton.hidden, false);
    assert.equal(svgButton.hidden, false);
  });
});

/** The window with every setting of a pen, the paper or the light of a sketch, and a sample in real ink. */
import { checkPlot, isWetKind } from "../plotter/plot.js";
import { createSettingRow } from "./control-panel.js";
import { dressPen, LIGHT_KEYS } from "./plot-pens.js";
import { SketchInk } from "./sketch-ink.js";

const SAMPLE_PAUSE_MS = 90;
const SAMPLE_SPEED = 60;
const SAMPLE_PAPER = { width: 72, height: 24 };

/** A wave, a loop, strokes that cross, and a pen that rests: enough to see its width, shading, edges and layers. */
function planSample(pen, look) {
  const wave = { xs: [], ys: [] };
  const loops = { xs: [], ys: [] };

  for (let step = 0; step <= 90; step += 1) {
    const share = step / 90;

    wave.xs.push(5 + share * 26);
    wave.ys.push(12 + Math.sin(share * Math.PI * 3) * 6);
    loops.xs.push(35 + share * 14 - Math.sin(share * Math.PI * 6) * 3);
    loops.ys.push(12 - Math.cos(share * Math.PI * 6) * 6);
  }

  const strokes = [0, 1, 2].flatMap((row) => [
    { xs: [53, 64], ys: [6 + row * 5, 8 + row * 5] },
    { xs: [55 + row * 3.4, 54 + row * 3.4], ys: [4, 20] },
  ]);
  const blot = { xs: [68], ys: [12], rests: [{ index: 0, seconds: 1.2 }] };

  if (isWetKind(pen.pen)) {
    // It needs something to work on, and goes over some of it.
    const under = pen.pen === "eraser" ? { pen: "pencil", lead: "2B" } : { pen: "fountain-pen" };
    const passes = [18, 42, 60].map((x) => ({ xs: [x, x], ys: [5, 20], pen: 1 }));

    return { ...checkPlot({ ...SAMPLE_PAPER, pens: [{}, {}], lines: [wave, loops, ...strokes, ...passes] }), pens: [dressPen(under), pen], look };
  }

  return { ...checkPlot({ ...SAMPLE_PAPER, pens: [{}], lines: [wave, loops, ...strokes, blot] }), pens: [pen], look };
}

/** Which options the code works out by itself, in words. */
export function describeComputed(options) {
  const computed = options.filter(({ isPlain, word }) => word && !isPlain).map(({ word }) => word);

  return computed.length > 0 ? `Your code works out ${computed.join(", ")}. That stays, unless you change it here.` : "";
}

/** One window for all of them, as only one is open at a time. */
export function connectSetupEditor(playground, { dialog }) {
  const find = (name) => dialog.querySelector(`[data-pen="${name}"]`);
  const seen = { title: find("title"), kind: find("kind"), presets: find("presets"), presetsGroup: find("presets-group"), rows: find("rows"), note: find("note"), done: find("done") };
  const canvas = find("sample");
  const ink = new SketchInk(playground, { canvas: find("ink"), preview: canvas, place: { zoom: 1, x: 0.5, y: 0.5 }, onChange() {} });
  /** The rows read these, so they stay the same object. */
  const settings = {};
  /** What is open. See `open`. */
  let spec = null;
  let groups = [];
  let changes = {};
  let otherInk = null;
  let sampleTimer = 0;
  let samples = 0;
  /** What the ink of the sample was drawn with, apart from its light. */
  let drawnWith = null;

  Object.assign(canvas, { width: SAMPLE_PAPER.width * 10, height: SAMPLE_PAPER.height * 10 });

  function refresh() {
    const { pen, look } = spec.dress(changes);

    Object.assign(settings, playground.settings, look, pen);
    seen.kind.value = settings.pen;

    for (const { element, rows } of groups) {
      for (const { key, row, refresh: refreshRow } of rows) {
        row.hidden = !spec.hasSetting(settings.pen, key);
        refreshRow();
      }

      element.hidden = rows.every(({ row }) => row.hidden);
    }

    seen.done.disabled = Object.keys(changes).length === 0;
    clearTimeout(sampleTimer);
    sampleTimer = setTimeout(() => drawSample(pen, look), SAMPLE_PAUSE_MS);
  }

  async function drawSample(pen, look) {
    if (!dialog.open) {
      return;
    }

    const wanted = JSON.stringify([pen, Object.entries(look).filter(([key]) => !LIGHT_KEYS.includes(key))]);

    if (wanted === drawnWith) {
      ink.relight(look);
      return;
    }

    samples += 1;

    const sample = samples;

    drawnWith = null;

    try {
      await ink.start(planSample(pen, look), { speed: SAMPLE_SPEED });
      await ink.finish();

      if (sample === samples) {
        drawnWith = wanted;
      }
    } catch (error) {
      console.error(error);
      seen.note.textContent = `The sample could not be drawn: ${error.message}.`;
    }
  }

  function change(values) {
    changes = { ...changes, ...values };
    refresh();
  }

  function listPresets() {
    const presets = spec.listPresets(settings.pen);

    seen.presetsGroup.hidden = presets.length === 0;
    seen.presets.replaceChildren(...presets.map(({ name, picture, use }) => {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "tool";
      button.append(picture, name);
      button.addEventListener("click", () => {
        changes = use(changes);
        refresh();
      });

      return button;
    }));
  }

  function createGroup({ title, controls }) {
    const element = document.createElement("section");
    const heading = document.createElement("h3");
    const rows = controls.map((control) => ({ key: control.key, ...createSettingRow(control, settings, (key, value) => change({ [key]: value }), "sketch-setup-") }));

    heading.textContent = title;
    element.append(heading, ...rows.map(({ row }) => row));

    return { element, rows };
  }

  seen.kind.addEventListener("change", () => {
    change({ pen: seen.kind.value });
    listPresets();
  });
  seen.done.addEventListener("click", () => {
    const wanted = changes;

    dialog.close();
    spec.onDone(wanted, settings.pen);
  });
  dialog.addEventListener("close", () => {
    clearTimeout(sampleTimer);
    samples += 1;
    drawnWith = null;
    ink.stop();
    playground.sketchInk = otherInk;
  });

  return {
    /**
     * `dress(changes)` gives the `pen` and the `look` with all their settings, `hasSetting(kind, key)` says which rows show,
     * `listPresets(kind)` gives `{ name, picture, use(changes) }`, and `onDone(changes, kind)` puts them in the code.
     * `kinds` are the kinds of pen to choose from, or null.
     */
    open(opened) {
      spec = opened;
      changes = {};
      seen.title.textContent = spec.title;
      seen.note.textContent = spec.note;
      seen.kind.closest("label").hidden = !spec.kinds;
      seen.kind.replaceChildren(...(spec.kinds ?? []).map(({ id, label }) => new Option(label, id)));
      seen.kind.disabled = Boolean(spec.kindIsFixed);
      seen.presetsGroup.open = false;
      groups = spec.groups.map(createGroup);
      seen.rows.replaceChildren(...groups.map(({ element }) => element));
      otherInk = playground.sketchInk;
      playground.sketchInk = ink;
      dialog.showModal();
      dialog.querySelector(".pen-editor-body").scrollTop = 0;
      refresh();
      listPresets();
      // Not the list, which would be outlined as a whole.
      (spec.kinds ? seen.kind : seen.rows.querySelector("input, select")).focus({ preventScroll: true });
    },
  };
}

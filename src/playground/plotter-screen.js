/** The plotter: a sketch you write, or an SVG file, with a preview of its lines and the buttons that draw it in ink. */
import { SKETCH_EXAMPLES } from "../hand/examples.js";
import { PAPER_SIZES, shortenTravel } from "../plotter/plot.js";
import { estimatePlot, USUAL_SPEED } from "../plotter/plotter-motion.js";
import { createSketchLanguage } from "../plotter/sketch-language.js";
import { SketchRunner } from "../plotter/sketch-runner.js";
import { readSvgLines } from "../plotter/svg-lines.js";
import { CodeEditor } from "./code-editor.js";
import { KeptSketches } from "./kept-sketches.js";
import { createColourFinder, PEN_CHOICES, plotFromLayers, preparePlot } from "./plot-pens.js";

const TYPING_PAUSE_MS = 350;
const DELETE_ASKS_MS = 4000;
/** A sketch that takes longer than this says that it is running. */
const QUICK_RUN_MS = 400;

export function describeTime(seconds) {
  const whole = Math.max(1, Math.round(seconds));

  if (whole < 60) {
    return `${whole} s`;
  }

  return whole < 3600 ? `${Math.floor(whole / 60)} min ${whole % 60} s` : `${Math.floor(whole / 3600)} h ${Math.round((whole % 3600) / 60)} min`;
}

export function describePaperSize({ width, height }) {
  const near = (one, other) => Math.abs(one - other) < 0.6;
  const name = Object.entries(PAPER_SIZES).find(([, [short, long]]) => (near(width, short) && near(height, long)) || (near(width, long) && near(height, short)))?.[0];

  return name ? `${name} paper` : `${Math.round(width)} × ${Math.round(height)} mm paper`;
}

function describeLength(mm) {
  return mm < 1000 ? `${Math.round(mm)} mm` : `${(mm / 1000).toFixed(1)} m`;
}

/** Draws the lines of a plot as they are, without ink. */
function paintPreview(canvas, plot, { showsTravel, paperColour }) {
  const ratio = globalThis.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const scale = width / plot.width;
  const context = canvas.getContext("2d");

  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round((width * plot.height * ratio) / plot.width);
  context.scale((canvas.width / width) * scale, (canvas.width / width) * scale);
  context.fillStyle = paperColour;
  context.fillRect(0, 0, plot.width, plot.height);
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const { xs, ys, pen, rests } of plot.lines) {
    const { inkColor, nibWidth, pen: kind } = plot.pens[pen];

    context.strokeStyle = inkColor;
    context.globalAlpha = kind === "highlighter" ? 0.5 : 0.9;
    context.lineWidth = Math.max(nibWidth, 0.7 / scale);
    context.beginPath();
    context.moveTo(xs[0], ys[0]);

    for (let index = 1; index < xs.length; index += 1) {
      context.lineTo(xs[index], ys[index]);
    }

    context.stroke();

    // A blot grows for as long as the pen rests.
    for (const { index, seconds } of xs.length === 1 ? [{ index: 0, seconds: 0 }, ...rests] : rests) {
      context.fillStyle = inkColor;
      context.beginPath();
      context.arc(xs[index], ys[index], (context.lineWidth / 2) * (1 + Math.sqrt(seconds)), 0, Math.PI * 2);
      context.fill();
    }
  }

  if (showsTravel) {
    context.globalAlpha = 0.75;
    context.strokeStyle = "#e0284a";
    context.lineWidth = 0.8 / scale;
    context.setLineDash([3 / scale, 3 / scale]);
    context.beginPath();

    for (let index = 1; index < plot.lines.length; index += 1) {
      const from = plot.lines[index - 1];
      const to = plot.lines[index];

      context.moveTo(from.xs.at(-1), from.ys.at(-1));
      context.lineTo(to.xs[0], to.ys[0]);
    }

    context.stroke();
  }
}

export function connectPlotter(playground, { panel, openButton, onDraw, runner = new SketchRunner() }) {
  const find = (name) => panel.querySelector(`[data-plotter="${name}"]`);
  const kept = new KeptSketches();
  const findColour = createColourFinder();
  const known = new Set(Object.keys(createSketchLanguage().language));
  const seen = { choice: find("choice"), name: find("name"), remove: find("remove"), message: find("message"), pens: find("pens"), sliders: find("sliders"), facts: find("facts"), preview: find("preview"), plot: find("plot"), finish: find("finish"), speed: find("speed"), speedNow: find("speed-now"), route: find("route"), travel: find("travel"), another: find("another"), notes: find("notes"), title: find("title"), fileInput: find("file") };
  /** What is open: a sketch by its id, or a file. */
  let source = null;
  let seed = 1;
  let sliderValues = {};
  let plot = null;
  /** Whether the plot is of what is open now, as it is now. */
  let isFresh = false;
  let runTimer = 0;
  let drawing = false;
  const routes = { sketch: false, file: true };

  const editor = new CodeEditor(find("editor"), {
    known,
    onChange(code) {
      try {
        if (kept.find(source.id)) {
          kept.change(source.id, { code });
        } else {
          const example = SKETCH_EXAMPLES.find(({ id }) => id === source.id);

          // The examples stay as they are. What you change is yours.
          source = { kind: "sketch", id: kept.add(`My ${example.label.toLowerCase()}`, code).id };
          listSketches();
        }
      } catch (error) {
        say(`This browser has no room to keep the sketch (${error.message}). Copy it before you leave.`, true);
      }

      runSoon();
    },
    onRun: () => draw(true),
  });

  function say(text, isProblem = false) {
    seen.message.textContent = text;
    seen.message.classList.toggle("problem", isProblem);
  }

  function listSketches() {
    const group = (label, sketches) => {
      const element = document.createElement("optgroup");

      element.label = label;
      element.append(...sketches.map(({ id, name }) => new Option(name, id)));
      return element;
    };
    const own = kept.sketches.length > 0 ? [group("Yours", kept.sketches)] : [];

    seen.choice.replaceChildren(...own, group("Examples", SKETCH_EXAMPLES.map(({ id, label }) => ({ id, name: label }))));
    seen.choice.value = source.id;

    const mine = kept.find(source.id);

    seen.name.closest("label").hidden = !mine;
    seen.remove.hidden = !mine;
    seen.name.value = mine?.name ?? "";
  }

  function openSketch(id) {
    const sketch = kept.find(id) ?? SKETCH_EXAMPLES.find((example) => example.id === id) ?? SKETCH_EXAMPLES[0];

    source = { kind: "sketch", id: sketch.id };
    seed = playground.seed;
    sliderValues = {};
    kept.open(sketch.id);
    editor.value = sketch.code ?? sketch.sketch;
    showKind();
    listSketches();
    run();
  }

  function showKind() {
    panel.dataset.kind = source.kind;
    seen.title.textContent = source.kind === "file" ? source.name : "Sketch";
    seen.route.checked = routes[source.kind];
    seen.notes.textContent = "";
    say("");
  }

  function runSoon() {
    isFresh = false;
    clearTimeout(runTimer);
    runTimer = setTimeout(run, TYPING_PAUSE_MS);
  }

  async function run() {
    clearTimeout(runTimer);
    isFresh = false;

    const started = source;
    const slowTimer = setTimeout(() => say("Running…"), QUICK_RUN_MS);

    try {
      if (source.kind === "file") {
        plot = preparePlot(plotFromLayers(source.file, source.choices), findColour);
      } else {
        const result = await runner.run(editor.value, { seed, values: sliderValues });

        // A newer run is on its way, or something else was opened.
        if (!result || source !== started) {
          return;
        }

        plot = preparePlot(result, findColour);
        listSliders(Array.isArray(result.sliders) ? result.sliders : []);
        editor.markProblem(null);
        say((Array.isArray(result.printed) ? result.printed : []).slice(0, 100).map((line) => String(line).slice(0, 500)).join("\n"));
      }
    } catch (error) {
      // The last good drawing stays in the preview, but what is on screen is not what would be drawn.
      plot = null;
      seen.plot.disabled = true;
      seen.finish.disabled = true;
      editor.markProblem(error.line ?? null);
      say(`${error.line ? `Line ${error.line}: ` : ""}${error.message}`, true);
      return;
    } finally {
      clearTimeout(slowTimer);
    }

    isFresh = true;
    refresh();
  }

  function listSliders(sliders) {
    const usable = sliders.slice(0, 24).filter(({ value, least, most, step }) => [value, least, most, step].every(Number.isFinite)).map((slider) => ({ ...slider, name: String(slider.name).slice(0, 60) }));
    const shape = JSON.stringify(usable.map(({ name, least, most, step }) => [name, least, most, step]));

    // The one that is being dragged must not be replaced.
    if (seen.sliders.dataset.shape === shape) {
      usable.forEach(({ value }, index) => {
        const field = seen.sliders.children[index];

        field.querySelector("output").textContent = Number(value.toFixed(3));

        if (document.activeElement !== field.querySelector("input")) {
          field.querySelector("input").value = value;
        }
      });
      return;
    }

    seen.sliders.dataset.shape = shape;
    seen.sliders.replaceChildren(...usable.map(({ name, value, least, most, step }) => {
      const label = document.createElement("label");
      const title = document.createElement("span");
      const now = document.createElement("output");
      const input = document.createElement("input");

      label.className = "plotter-slider";
      title.textContent = name;
      Object.assign(input, { type: "range", min: least, max: most, step: step > 0 ? step : "any" });
      input.value = value;
      now.textContent = Number(value.toFixed(3));
      input.addEventListener("input", () => {
        sliderValues = { ...sliderValues, [name]: Number(input.value) };
        now.textContent = Number(Number(input.value).toFixed(3));
        runSoon();
      });
      label.append(title, now, input);
      return label;
    }));
  }

  /** What would be drawn, in its order. */
  function arrange() {
    return seen.route.checked ? shortenTravel(plot) : plot;
  }

  function refresh() {
    if (!plot || !panel.open) {
      return;
    }

    const arranged = arrange();
    const speed = Number(seen.speed.value);
    const { scale } = playground.measurePlot(plot);
    const isEmpty = plot.lines.length === 0;
    // The pen goes over the sheet, where a large paper is drawn smaller.
    const { seconds } = estimatePlot({ lines: arranged.lines.map((line) => ({ ...line, xs: line.xs.map((x) => x * scale), ys: line.ys.map((y) => y * scale) })) }, speed);
    const { drawn, travelled } = estimatePlot(arranged, speed);

    seen.plot.disabled = isEmpty;
    seen.finish.disabled = isEmpty;
    seen.speed.closest("label").hidden = !isEmpty && plot.lines.every((line) => line.speed);
    seen.speedNow.textContent = `${speed} mm/s`;
    seen.facts.textContent = isEmpty
      ? "Nothing to draw yet."
      : `${describePaperSize(plot)}${scale < 0.995 ? `, drawn at ${Math.round(scale * 100)}% to fit the sheet` : ""}. ${plot.lines.length.toLocaleString("en")} ${plot.lines.length === 1 ? "line" : "lines"}, ${describeLength(drawn)} drawn and ${describeLength(travelled)} in the air. About ${describeTime(seconds)}.`;
    paintPreview(seen.preview, arranged, { showsTravel: seen.travel.checked, paperColour: playground.settings.paperColor });
  }

  function listPens() {
    seen.pens.replaceChildren(...source.file.layers.map(({ name, lines }, index) => {
      const choice = source.choices[index];
      const row = document.createElement("fieldset");
      const title = document.createElement("legend");
      const on = Object.assign(document.createElement("input"), { type: "checkbox", checked: choice.on });
      const colour = Object.assign(document.createElement("input"), { type: "color", value: choice.inkColor });
      const kind = document.createElement("select");
      const width = Object.assign(document.createElement("input"), { type: "number", min: 0.1, max: 12, step: 0.05, value: choice.nibWidth });
      const label = document.createElement("label");
      const text = `${name || `Pen ${index + 1}`} · ${lines.length.toLocaleString("en")} ${lines.length === 1 ? "line" : "lines"}`;

      row.className = "plotter-pen";
      label.append(on, ` ${text}`);
      title.append(label);
      colour.setAttribute("aria-label", `Ink of ${text}`);
      kind.setAttribute("aria-label", `Pen for ${text}`);
      width.setAttribute("aria-label", `Width of ${text}, in mm`);
      kind.append(...PEN_CHOICES.map((pen) => new Option(pen.label, pen.id)));
      kind.value = choice.pen;
      on.addEventListener("change", () => change({ on: on.checked }));
      colour.addEventListener("input", () => change({ inkColor: colour.value }));
      kind.addEventListener("change", () => {
        width.value = PEN_CHOICES.find(({ id }) => id === kind.value).width;
        change({ pen: kind.value, nibWidth: Number(width.value) });
      });
      width.addEventListener("input", () => {
        if (width.validity.valid && width.value !== "") {
          change({ nibWidth: Number(width.value) });
        }
      });
      row.append(title, colour, kind, width, "mm");

      function change(values) {
        Object.assign(choice, values);
        runSoon();
      }

      return row;
    }));
  }

  /** Opens an SVG that Pen did not make. Throws if there is nothing in it to draw. */
  function openFile(name, text) {
    const file = readSvgLines(text, { findColour });

    if (file.layers.length === 0) {
      throw new Error(file.skippedWords > 0 ? "that file has only words. Turn them into paths first, in the program that made it" : "that file has no lines to draw");
    }

    const [usual] = PEN_CHOICES;

    source = {
      kind: "file", name, file,
      choices: file.layers.map(({ color }) => ({ on: true, pen: usual.id, inkColor: color, nibWidth: usual.width })),
    };
    showKind();
    listPens();

    const left = [
      file.skippedWords > 0 && `${file.skippedWords} ${file.skippedWords === 1 ? "piece of text" : "pieces of text"} (turn text into paths to keep it)`,
      file.skippedPictures > 0 && `${file.skippedPictures} ${file.skippedPictures === 1 ? "picture" : "pictures"}`,
    ].filter(Boolean);

    seen.notes.textContent = left.length > 0 ? `Left out: ${left.join(", and ")}.` : "";
    show();
    run();
  }

  function show() {
    if (!panel.open) {
      panel.showModal();
      panel.scrollTop = 0;
    }
  }

  function openSketches(id = kept.last) {
    show();
    openSketch(id);
  }

  async function draw(replays) {
    if (drawing) {
      return;
    }

    drawing = true;

    try {
      // What was typed a moment ago has to be in it.
      if (!isFresh) {
        await run();
      }

      if (!isFresh || !plot || plot.lines.length === 0) {
        return;
      }

      const name = source.kind === "file" ? source.name : seen.choice.selectedOptions[0]?.textContent;
      const arranged = arrange();
      // Planned first: if it would take too long, the sheet stays as it is.
      const planned = playground.planPlot(arranged, { speed: Number(seen.speed.value) });

      await onDraw(async () => {
        await playground.openPlanned(planned, { replays });
        return { name };
      });
      panel.close();
    } catch (error) {
      console.error(error);
      say(`That did not work: ${error.message}.`, true);
    } finally {
      drawing = false;
    }
  }

  let deleteTimer = 0;

  function askToDelete(asks) {
    clearTimeout(deleteTimer);
    seen.remove.textContent = asks ? "Really delete?" : "Delete";
    seen.remove.dataset.asks = asks ? "yes" : "";

    if (asks) {
      deleteTimer = setTimeout(() => askToDelete(false), DELETE_ASKS_MS);
    }
  }

  openButton.addEventListener("click", () => openSketches());
  seen.choice.addEventListener("change", () => {
    askToDelete(false);
    openSketch(seen.choice.value);
  });
  seen.name.addEventListener("change", () => {
    try {
      kept.change(source.id, { name: seen.name.value });
    } catch (error) {
      say(`The name could not be kept: ${error.message}.`, true);
    }

    listSketches();
  });
  find("new").addEventListener("click", () => {
    try {
      openSketch(kept.add("My sketch", SKETCH_EXAMPLES[0].sketch).id);
      editor.field.focus();
    } catch (error) {
      say(`This browser has no room for another sketch: ${error.message}.`, true);
    }
  });
  seen.remove.addEventListener("click", () => {
    if (seen.remove.dataset.asks !== "yes") {
      askToDelete(true);
      return;
    }

    askToDelete(false);
    kept.remove(source.id);
    openSketch(null);
  });
  find("open-file").addEventListener("click", () => seen.fileInput.click());
  seen.fileInput.addEventListener("change", async () => {
    const [chosen] = seen.fileInput.files ?? [];

    seen.fileInput.value = "";

    if (chosen) {
      try {
        openFile(chosen.name.replace(/\.svg$/i, ""), await chosen.text());
      } catch (error) {
        say(`Not opened: ${error.message}.`, true);
      }
    }
  });
  find("to-sketches").addEventListener("click", () => openSketches());
  seen.another.addEventListener("click", () => {
    seed += 1;
    run();
  });
  seen.speed.value = USUAL_SPEED;
  seen.speed.addEventListener("input", refresh);
  seen.travel.addEventListener("change", refresh);
  seen.route.addEventListener("change", () => {
    routes[source.kind] = seen.route.checked;
    refresh();
  });
  seen.plot.addEventListener("click", () => draw(true));
  seen.finish.addEventListener("click", () => draw(false));
  new ResizeObserver(() => refresh()).observe(seen.preview.parentElement);

  return {
    openSketches,
    openFile,
    /** A sketch that comes with Pen, as a plot ready to draw. */
    async plotExample({ sketch }, seedOfDrawing) {
      return shortenTravel(preparePlot(await runner.run(sketch, { seed: seedOfDrawing }), findColour));
    },
  };
}

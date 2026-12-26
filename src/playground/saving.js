import { QUALITY_LEVELS } from "../presets/quality-levels.js";
import { writeGCode } from "../export/g-code.js";
import { writePlotterSvg } from "../export/plotter-svg.js";
import { keepPenLines, shortenTravel } from "../plotter/plot.js";
import { openDialog } from "./dialogs.js";
import { FinerSheet } from "./finer-sheet.js";
import { connectGCodeSettings } from "./g-code-settings.js";
import { plotFromPage } from "./page-plot.js";
import { takeInkAsync } from "../simulation/ink-snapshot.js";
import { drawPreview, keepDrawing } from "./saved-drawings.js";
import { SVG_FILE_NAME, drawingSvg } from "./svg-export.js";
import { drawPicture, pictureBlob } from "./svg-picture.js";

const PICTURE_SCALES = [1, 2, 3];
const PICTURE_NAME = "pen-playground.png";
const SVG_TYPE = { type: "image/svg+xml" };
/** What Export can make: the title of its settings, and what its button says. */
const FORMATS = {
  picture: { title: "Export picture", save: "Save picture" },
  svg: { title: "Export SVG", save: "Save SVG" },
  "g-code": { title: "Export G-code", save: "Save G-code" },
  drawing: { title: "Keep in Drawings", save: "Keep drawing" },
};

function downloadByLink(name, blob) {
  const link = document.createElement("a");

  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

/** How this page can hand over a file, or null where it cannot. Inside a frame, links that download are blocked, but the page around it may offer its own way. */
export async function findDownload() {
  if (window.top === window) {
    return downloadByLink;
  }

  const downloads = await window.claude?.use("downloads");

  return downloads ? (name, blob) => downloads.save({ filename: name, data: blob }) : null;
}

function measurePicture({ canvas }, scale) {
  const pixels = (window.devicePixelRatio || 1) * scale;

  return { width: Math.round(canvas.clientWidth * pixels), height: Math.round(canvas.clientHeight * pixels) };
}

/** Takes the sheet as it is now, and calls `use` with a copy of it in the wanted quality. */
/** Takes a drawing, including WebGPU ink when it is wanted, after the GPU has finished copying it. */
async function captureDrawing(playground, withInk) {
  if (!withInk || !playground.simulation || !playground.simulation.gl?.isWebGpu) {
    return playground.takeDrawing({ withInk });
  }

  const drawing = playground.takeDrawing({ withInk: false });

  drawing.ink = await takeInkAsync(playground.simulation);

  return drawing;
}

async function withCopy(playground, qualityName, onProgress, use, options) {
  const asDrawn = qualityName === playground.qualityName;
  const drawing = await captureDrawing(playground, asDrawn || !playground.simulation.recording.complete);
  const sheet = new FinerSheet(drawing, QUALITY_LEVELS[qualityName], options);

  try {
    await sheet.make(onProgress);

    return await use(sheet, drawing);
  } finally {
    sheet.close();
  }
}

/** The picture with the SVG renderer: its light ink, at the chosen size, from the strokes on the sheet. */
async function svgPicture(playground, { width, height, transparent }) {
  const canvas = await drawPicture(playground.svgScene.strokes, {
    page: playground.page,
    view: playground.shownView,
    width,
    height,
    settings: playground.settings,
    seed: playground.seed,
    transparent,
    time: playground.svgScene.time,
  });

  return pictureBlob(canvas);
}

async function savePicture(playground, qualityName, { scale, transparent }, onProgress, download) {
  const { width, height } = measurePicture(playground, scale);
  const picture = playground.svg
    ? await svgPicture(playground, { width, height, transparent })
    : await withCopy(playground, qualityName, onProgress, (sheet) => sheet.drawPicture(width, height), { transparent });

  await download(PICTURE_NAME, picture);
}

/** `file` says which drawing this is, and what it is called. Gives back its id. */
export async function saveDrawing(playground, qualityName, onProgress = () => {}, file = {}) {
  playground.takeCanvasBack();
  playground.layFreshSheet();
  playground.draw();
  // WebGPU only collects its work until then, and the picture would be empty.
  playground.gl?.flushBatch?.();

  // Started before anything else waits, so that it shows the same moment as the ink.
  const drawingPreview = drawPreview(playground.canvas);

  if (playground.svg) {
    // There is no simulation to make finer ink with, so quality has nothing to change: the drawing is kept as
    // it is drawn, and opening it draws it again.
    return keepDrawing(playground.takeDrawing({ withInk: false }), await drawingPreview, file);
  }

  if (qualityName === playground.qualityName) {
    const drawing = await captureDrawing(playground, true);

    return keepDrawing(drawing, await drawingPreview, file);
  }

  const finer = await withCopy(playground, qualityName, onProgress, async (sheet, drawing) => ({ ...drawing, quality: qualityName, ink: await sheet.takeInk() }));

  return keepDrawing(finer, await drawingPreview, file);
}

/** The SVG is built from the performance and the settings, so it needs neither the ink simulation nor a finer sheet: both renderers can hand it over. */
async function saveSvg(playground, download) {
  const svg = drawingSvg(playground);

  await download(SVG_FILE_NAME, new Blob([svg], SVG_TYPE));
}

/** What the Quality choice means here, or that this renderer has no use for it. */
export function describeQuality(playground, qualityName) {
  if (playground.svg) {
    return "Quality sets how finely the simulation works out the ink. The SVG renderer draws the strokes without it, so Quality does not apply.";
  }

  if (qualityName === playground.qualityName) {
    return "The ink as it is on the sheet.";
  }

  if (playground.simulation.recording.complete) {
    return "Every stroke is drawn again with finer ink. This can take a while, and you can carry on meanwhile.";
  }

  return "This drawing was saved before strokes were recorded, so only the paper gets finer.";
}

/** What would go in a file for a plotter. */
export function describePlot({ width, height, pens, lines }) {
  if (lines.length === 0) {
    return "There are no lines on the sheet to export yet.";
  }

  const used = new Set(lines.map(({ pen }) => pen)).size;

  return `${lines.length.toLocaleString("en")} ${lines.length === 1 ? "line" : "lines"} with ${used === 1 ? "one pen" : `${used} pens`}, on ${Math.round(width)} × ${Math.round(height)} mm.`;
}

/**
 * The Export dialog: first the format, then the settings that it needs. `keep` stores the drawing in this browser in the quality it is
 * given, and `getName` says what the drawing is called. Gives back `exportLines`, for lines that are not on the sheet.
 */
export function connectSaving(playground, button, panel, { keep = (quality, onProgress) => saveDrawing(playground, quality, onProgress), getName = () => "Drawing" } = {}) {
  const label = button.textContent;
  const form = panel.querySelector("form");
  const { quality, size, paper, svgFor } = form.elements;
  const qualityChoice = quality.closest("label");
  const note = panel.querySelector("[data-quality-note]");
  const title = panel.querySelector("h2");
  const formats = panel.querySelector(".export-formats");
  const formatButtons = [...panel.querySelectorAll("[data-format]")];
  const parts = [...panel.querySelectorAll("[data-formats]")];
  const forPage = [...panel.querySelectorAll("[data-for-page]")];
  const forLines = [...panel.querySelectorAll("[data-for-lines]")];
  const facts = panel.querySelector("[data-g-code-facts]");
  const svgNote = panel.querySelector("[data-svg-note]");
  const plotterNote = panel.querySelector("[data-plotter-note]");
  const leftOut = panel.querySelectorAll("[data-left-out]");
  const problem = panel.querySelector("[data-export-problem]");
  const submit = panel.querySelector('[type="submit"]');
  const back = panel.querySelector("[data-back]");
  const machine = connectGCodeSettings(panel);
  let download = null;
  let format = null;
  /** The lines for a plotter: { plot, name, speed, onSaved }. Those of the sheet have no speed of their own, and nobody else to tell. */
  let source = null;

  function listFormats() {
    const isOfSheet = !source?.onSaved;

    // Only handing over a file needs the page's download: a drawing is stored in this browser instead.
    for (const choice of formatButtons) {
      const { format: offered } = choice.dataset;

      choice.hidden = (!download && offered !== "drawing") || (!isOfSheet && offered !== "svg" && offered !== "g-code");
    }

    forPage.forEach((element) => { element.hidden = !isOfSheet; });
    forLines.forEach((element) => { element.hidden = isOfSheet; });
  }

  function offerDownload(found) {
    download = found;
    listFormats();
  }

  /** Whether the SVG is to be lines for a plotter, which is all that lines from another screen can be. */
  function isForPlotter() {
    return Boolean(source?.onSaved) || svgFor.value === "plotter";
  }

  function explainSvg() {
    plotterNote.hidden = !isForPlotter();
    svgNote.hidden = isForPlotter();
  }

  offerDownload(null);
  findDownload().then(offerDownload, console.error);

  function explainQuality() {
    note.textContent = describeQuality(playground, quality.value);
  }

  function refresh() {
    const wanted = quality.value;
    const scale = size.value || "1";
    const levels = Object.entries(QUALITY_LEVELS).filter(([, level]) => level.detail >= playground.quality.detail);

    quality.replaceChildren(...levels.map(([name, level]) => new Option(name === playground.qualityName ? `${level.label}, as drawn` : level.label, name)));
    quality.value = levels.some(([name]) => name === wanted) ? wanted : playground.qualityName;

    size.replaceChildren(
      ...PICTURE_SCALES.map((choice) => {
        const { width, height } = measurePicture(playground, choice);

        return new Option(`${width} × ${height}${choice === 1 ? ", as on screen" : ""}`, choice);
      }),
    );
    size.value = scale;
    // Quality is the simulation's detail; the SVG renderer has no simulation to make finer or coarser.
    qualityChoice.hidden = playground.svg;
    explainQuality();
  }

  /** Shows the settings of a format, or with null the formats to choose from. */
  function choose(wanted) {
    format = wanted;
    title.textContent = FORMATS[format]?.title ?? "Export";
    problem.textContent = "";
    formats.hidden = format !== null;
    submit.hidden = format === null;
    submit.disabled = false;
    back.hidden = format === null;
    listFormats();
    explainSvg();
    leftOut.forEach((element) => { element.hidden = !(source?.plot.leftOut > 0); });

    for (const part of parts) {
      part.hidden = !part.dataset.formats.split(" ").includes(format);
      // What does not show must not be able to stop the form.
      part.disabled = part.hidden;
    }

    if (format !== null) {
      submit.textContent = FORMATS[format].save;
    }

    if (format === "g-code") {
      useSheet();
      machine.show();
      facts.textContent = describePlot(source.plot);
      submit.disabled = source.plot.lines.length === 0;
    }
  }

  function useSheet() {
    source ??= { plot: plotFromPage(playground), name: getName() };
  }

  function showProgress(share) {
    button.textContent = `${Math.floor(share * 100)}%`;
  }

  async function saveGCode() {
    const settings = machine.read();
    const { plot, name, speed = settings.drawSpeed, onSaved } = source;
    const arranged = !onSaved && settings.shortens ? shortenTravel(plot) : plot;

    await saveLines("gcode", new Blob([writeGCode(arranged, { ...settings, name, speed })], { type: "text/plain" }));
  }

  async function savePlotterSvg() {
    useSheet();

    const { plot, name } = source;

    if (plot.lines.length === 0) {
      throw new Error("There are no lines to export yet");
    }

    await saveLines("svg", new Blob([writePlotterSvg(plot, { name })], SVG_TYPE));
  }

  async function saveLines(ending, blob) {
    const fileName = `${source.name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/ +/g, "-") || "drawing"}.${ending}`;

    await download(fileName, blob);
    source.onSaved?.(fileName);
  }

  quality.addEventListener("change", explainQuality);
  svgFor.addEventListener("change", explainSvg);

  button.addEventListener("click", () => {
    source = null;
    refresh();
    choose(null);
    openDialog(panel);
  });

  for (const choice of formatButtons) {
    choice.addEventListener("click", () => {
      try {
        choose(choice.dataset.format);
        submit.focus();
      } catch (error) {
        console.error(error);
        choose(null);
        problem.textContent = `That did not work: ${error.message}.`;
      }
    });
  }

  back.addEventListener("click", () => {
    const last = format;

    choose(null);
    formatButtons.find(({ dataset }) => dataset.format === last)?.focus();
  });
  panel.querySelector("[data-cancel]").addEventListener("click", () => panel.close());

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (format === null) {
      return;
    }

    if (source?.onSaved) {
      // It came from another screen, so the button on the bar cannot say how it went.
      try {
        await (format === "svg" ? savePlotterSvg() : saveGCode());
        panel.close();
      } catch (error) {
        console.error(error);
        problem.textContent = `That could not be saved: ${error.message}.`;
      }

      return;
    }

    panel.close();
    button.disabled = true;
    button.textContent = "Saving";
    button.title = "";

    // Lets the button change before the page is busy.
    await new Promise((resolve) => setTimeout(resolve, 30));

    try {
      if (format === "drawing") {
        await keep(quality.value, showProgress);
      } else {
        if (!download) {
          throw new Error("This page cannot download a file");
        }

        if (format === "svg") {
          await (isForPlotter() ? savePlotterSvg() : saveSvg(playground, download));
        } else if (format === "g-code") {
          await saveGCode();
        } else {
          await savePicture(playground, quality.value, { scale: Number(size.value), transparent: paper.value === "transparent" }, showProgress, download);
        }
      }

      button.textContent = "Saved";
    } catch (error) {
      console.error(error);
      button.textContent = "Not saved";
      button.title = error.message;
    }

    button.disabled = false;
    setTimeout(() => (button.textContent = label), 2500);
  });

  return {
    exportLines(lines) {
      source = { ...lines, plot: keepPenLines(lines.plot) };
      choose(null);
      openDialog(panel);
    },
  };
}

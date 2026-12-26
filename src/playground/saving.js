import { QUALITY_LEVELS } from "../presets/quality-levels.js";
import { openDialog } from "./dialogs.js";
import { FinerSheet } from "./finer-sheet.js";
import { takeInkAsync } from "../simulation/ink-snapshot.js";
import { drawPreview, keepDrawing } from "./saved-drawings.js";
import { SVG_FILE_NAME, drawingSvg } from "./svg-export.js";
import { drawPicture, pictureBlob } from "./svg-picture.js";

const PICTURE_SCALES = [1, 2, 3];
const PICTURE_NAME = "pen-playground.png";
const SVG_TYPE = { type: "image/svg+xml" };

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

/** `keep` stores the drawing in this browser in the quality it is given. */
export function connectSaving(playground, button, panel, { keep = (quality, onProgress) => saveDrawing(playground, quality, onProgress) } = {}) {
  const label = button.textContent;
  const form = panel.querySelector("form");
  const { quality, size, paper } = form.elements;
  const qualityChoice = quality.closest("label");
  const note = panel.querySelector("[data-quality-note]");
  const pictureButton = panel.querySelector('[value="picture"]');
  const pictureChoices = pictureButton.closest("fieldset");
  const svgButton = panel.querySelector('[value="svg"]');
  const svgNote = panel.querySelector("[data-svg-note]");
  let download = null;

  function offerDownload(found) {
    download = found;
    // Both renderers offer the same ways to save. Only handing over a file needs the page's download: Keep
    // drawing stores the drawing in this browser instead.
    pictureChoices.hidden = !found;
    svgButton.hidden = !found;
    svgNote.hidden = !found;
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

    if (!pictureChoices.hidden) {
      explainQuality();
    }
  }

  function showProgress(share) {
    button.textContent = `${Math.floor(share * 100)}%`;
  }

  quality.addEventListener("change", explainQuality);

  button.addEventListener("click", () => {
    refresh();
    openDialog(panel);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    panel.close();
    button.disabled = true;
    button.textContent = "Saving";
    button.title = "";

    // Lets the button change before the page is busy.
    await new Promise((resolve) => setTimeout(resolve, 30));

    try {
      const choice = event.submitter.value;

      if (choice === "drawing") {
        await keep(quality.value, showProgress);
      } else {
        if (!download) {
          throw new Error("This page cannot download a file");
        }

        if (choice === "svg") {
          await saveSvg(playground, download);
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
}

import { QUALITY_LEVELS } from "../presets/quality-levels.js";
import { openDialog } from "./dialogs.js";
import { FinerSheet } from "./finer-sheet.js";
import { drawPreview, keepDrawing } from "./saved-drawings.js";
import { SVG_FILE_NAME, drawingSvg } from "./svg-export.js";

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
async function findDownload() {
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
async function withCopy(playground, qualityName, onProgress, use, options) {
  const asDrawn = qualityName === playground.qualityName;
  const drawing = playground.takeDrawing({ withInk: asDrawn || !playground.simulation.recording.complete });
  const sheet = new FinerSheet(drawing, QUALITY_LEVELS[qualityName], options);

  try {
    await sheet.make(onProgress);

    return await use(sheet, drawing);
  } finally {
    sheet.close();
  }
}

async function savePicture(playground, qualityName, { scale, transparent }, onProgress, download) {
  const { width, height } = measurePicture(playground, scale);

  const picture = await withCopy(playground, qualityName, onProgress, (sheet) => sheet.drawPicture(width, height), { transparent });

  await download(PICTURE_NAME, picture);
}

async function saveDrawing(playground, qualityName, onProgress) {
  playground.layFreshSheet();
  playground.draw();

  // Started before anything else waits, so that it shows the same moment as the ink.
  const drawingPreview = drawPreview(playground.canvas);

  if (qualityName === playground.qualityName) {
    const drawing = playground.takeDrawing({ withInk: true });

    await keepDrawing(drawing, await drawingPreview);
    return;
  }

  const finer = await withCopy(playground, qualityName, onProgress, (sheet, drawing) => ({ ...drawing, quality: qualityName, ink: sheet.takeInk() }));

  await keepDrawing(finer, await drawingPreview);
}

/** The SVG is built from the performance and the settings, so it needs neither the ink simulation nor a finer sheet: both renderers can hand it over. */
async function saveSvg(playground, download) {
  const svg = drawingSvg(playground);

  await download(SVG_FILE_NAME, new Blob([svg], SVG_TYPE));
}

export function connectSaving(playground, button, panel) {
  const form = panel.querySelector("form");
  const { quality, size, paper } = form.elements;
  const note = panel.querySelector("[data-quality-note]");
  const pictureButton = panel.querySelector('[value="picture"]');
  const pictureChoices = pictureButton.closest("fieldset");
  const drawingButton = panel.querySelector('[value="drawing"]');
  const drawingNote = panel.querySelector("[data-drawing-note]");
  const picturePointer = panel.querySelector("[data-picture-pointer]");
  let download = null;

  function offerDownload(found) {
    download = found;
    // The picture is a WebGL sheet, so the SVG preview has neither it nor the choices that shape it. The SVG
    // download stays: it reads the performance, which either renderer has.
    pictureChoices.hidden = !found || playground.svg;
    drawingButton.hidden = playground.svg;
    // Each note only mentions what its own offer is: with no picture to download, the SVG note does not point at
    // one, and Keep drawing's note goes with its button.
    picturePointer.hidden = pictureChoices.hidden;
    drawingNote.hidden = drawingButton.hidden;
  }

  offerDownload(null);
  findDownload().then(offerDownload, console.error);

  function explainQuality() {
    const asDrawn = quality.value === playground.qualityName;

    if (asDrawn) {
      note.textContent = "The ink as it is on the sheet.";
    } else if (playground.simulation.recording.complete) {
      note.textContent = "Every stroke is drawn again with finer ink. This can take a while, and you can carry on meanwhile.";
    } else {
      note.textContent = "This drawing was saved before strokes were recorded, so only the paper gets finer.";
    }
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

      if (!download) {
        throw new Error("This page cannot download a file");
      }

      if (choice === "svg") {
        await saveSvg(playground, download);
      } else if (choice === "picture") {
        await savePicture(playground, quality.value, { scale: Number(size.value), transparent: paper.value === "transparent" }, showProgress, download);
      } else {
        await saveDrawing(playground, quality.value, showProgress);
      }

      button.textContent = "Saved";
    } catch (error) {
      console.error(error);
      button.textContent = "Not saved";
      button.title = error.message;
    }

    button.disabled = false;
    setTimeout(() => (button.textContent = "Save"), 2500);
  });
}

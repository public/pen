import { SETTLE, inkLite } from "../renderer/svg/lite.js";
import { markFromPenStroke, surfaceOf } from "../renderer/svg/pen-mark.js";

/*
   A picture of the sheet with the SVG renderer: its light ink, drawn as it is on the page but at the picture's
   own pixels. Each stroke becomes one mark made for that size (one picture pixel per CSS pixel), so the
   picture has the detail of the size it is saved at, not a screen's pixels stretched up. The paper is the
   sheet's colour, or nothing at all when only the ink is wanted.
*/

/**
 * The marks a picture is made of, at the picture's pixels: one per pen stroke, each with its own cropped
 * picture and where that goes on the sheet.
 */
export function pictureMarks(strokes, { page, view, width, height, seed = 0 }) {
  return strokes
    .map((stroke) => ({ stroke, mark: markFromPenStroke(stroke, { page, view, width, height, dpr: 1, seed }) }))
    .filter(({ mark }) => mark);
}

/** A PNG blob of a finished picture canvas. */
export function pictureBlob(canvas, type = "image/png") {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))), type);
  });
}

/**
 * Draws the drawing's strokes as one picture, the size asked for, with the SVG renderer's light ink. `time` is
 * the sheet's clock: a stroke the pen has not reached yet is left out, and one still being written is drawn as
 * far as the pen has got. `ink` and `makeCanvas` are for tests; the page uses light ink on a canvas of its own.
 */
export async function drawPicture(strokes, { page, view, width, height, settings, seed = 0, transparent = false, time = Infinity }, { ink = inkLite(), makeCanvas = () => document.createElement("canvas") } = {}) {
  const canvas = makeCanvas();

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!transparent) {
    context.fillStyle = surfaceOf(settings);
    context.fillRect(0, 0, width, height);
  }

  for (const { stroke, mark } of pictureMarks(strokes, { page, view, width, height, seed })) {
    if (time < stroke.start) {
      continue;
    }

    const local = time - stroke.start;
    const dry = local >= mark.duration + SETTLE.seconds;
    // A stroke still being written, or still wet, needs a surface of its own for its reveal.
    let scratch = null;

    if (!dry) {
      scratch = makeCanvas();
      scratch.width = Math.ceil(mark.width);
      scratch.height = Math.ceil(mark.height);
    }

    const picture = await ink.frame(mark, {
      t: Math.min(local, mark.duration + SETTLE.seconds),
      final: dry,
      canvas: scratch,
      context: scratch?.getContext("2d"),
      signal: new AbortController().signal,
    });

    if (!picture) {
      continue;
    }

    // As on the sheet, a highlighter's dye goes over what is already there.
    context.globalCompositeOperation = stroke.kind === "band" ? "multiply" : "source-over";
    context.drawImage(picture, Math.round(mark.origin.x), Math.round(mark.origin.y));
  }

  context.globalCompositeOperation = "source-over";

  return canvas;
}

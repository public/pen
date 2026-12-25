import { markPictureInWorker } from "./lite.js";

/*
   A mark's pictures for the worker compositor. The SVG text is still built by mark-worker.js; SVG decoding
   stays on the page because Chrome cannot decode an SVG in a worker (a worker has no Image). The decoded
   ImageBitmap is transferred to the worker once, and the page never sees the picture's pixels again.
*/

/** One SVG document as an ImageBitmap, decoded on the page. */
export async function svgBitmap(svg) {
  if (typeof createImageBitmap !== "function") {
    throw new Error("createImageBitmap is not available");
  }

  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const image = new Image();

  try {
    image.src = url;
    await image.decode();

    // createImageBitmap(blob with SVG) does not work in every browser's worker; the page's decoded image is
    // the reliable source, and its bitmap is transferable.
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

let showsImages = null;

/** Whether this browser shows an image inside an SVG as soon as that is decoded. Some leave it out. */
function canShowImages() {
  showsImages ??= (async () => {
    try {
      const canvas = new OffscreenCanvas(4, 4), context = canvas.getContext("2d");

      context.fillStyle = "#f00";
      context.fillRect(0, 0, 4, 4);

      const { result } = await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader);
        reader.onerror = reject;
        canvas.convertToBlob().then((blob) => reader.readAsDataURL(blob), reject);
      });

      context.clearRect(0, 0, 4, 4);
      context.drawImage(await svgBitmap(`<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><image width="4" height="4" href="${result}"/></svg>`), 0, 0);

      const [red, , , alpha] = context.getImageData(1, 1, 1, 1).data;

      return red === 255 && alpha === 255;
    } catch {
      return false;
    }
  })();

  return showsImages;
}

/** The whole mark's picture, and each pen stroke's own picture when a reveal needs to uncover them separately. */
export async function markBitmaps(mark) {
  const { svg, lines, strokeSvgs } = await markPictureInWorker(mark, { flat: await canShowImages() });
  const own = strokeSvgs.length > 1 ? await Promise.all(strokeSvgs.map(svgBitmap)) : [];

  return { lines, whole: await svgBitmap(svg), strokes: own };
}

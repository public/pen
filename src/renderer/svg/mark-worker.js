import { markFlatPicture } from "./flat-picture.js";
import { markPicture } from "./lite-svg.js";

/* Making a mark's SVG is a burst of pure JavaScript: doing it on the page's main thread is the long task that
   makes writing stutter. The worker makes the same picture from the same mark, and the page only waits for it. */

/** Without a canvas in the worker, a long line is just slow to read. */
const makePicture = (mark, flat) => (flat ? markFlatPicture(mark).catch(() => markPicture(mark)) : markPicture(mark));

self.onmessage = async ({ data }) => {
  const { id, mark, flat } = data;

  try {
    self.postMessage({ id, picture: await makePicture(mark, flat) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};

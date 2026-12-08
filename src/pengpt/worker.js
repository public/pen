import { accelerate, npz, Pen } from "./pen.js";

let newest = 0;

async function loadPen() {
  const response = await fetch(new URL("./hand.npz", import.meta.url));

  if (!response.ok) {
    throw new Error(`The handwriting model did not load (${response.status})`);
  }

  const pen = new Pen(await npz(await response.arrayBuffer()));

  // Without WebAssembly the model still writes, only more slowly.
  return accelerate(pen).catch(() => pen);
}

const loading = loadPen();
// Each request reports the failure itself.
loading.catch(() => {});

self.addEventListener("message", async ({ data: { id, text, hand } }) => {
  newest = id;

  try {
    const pen = await loading;
    const words = [];

    for await (const points of pen.write(text, hand)) {
      // Typing asks again before the last answer is done.
      if (id !== newest) {
        return;
      }

      words.push(points);
    }

    self.postMessage({ id, words });
  } catch (error) {
    self.postMessage({ id, problem: error.message });
  }
});

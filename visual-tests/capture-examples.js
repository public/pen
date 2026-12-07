// Draws whole examples in ink, each with its own pen, and leaves them to dry.
// Usage in the page: (await import("./visual-tests/capture-examples.js")).captureExamples("examples", ["pelican"])

const RECEIVER = "http://localhost:4748";
const DRYING_SECONDS = 25;
const { DEFAULT_SETTINGS } = await import(new URL("src/settings.js", document.baseURI));
const { findExample } = await import(new URL("src/examples.js", document.baseURI));

const { playground, jumpTo } = window.penPlayground;

export async function captureExamples(round, ids, changes = {}) {
  const ownSettings = { ...playground.settings };

  try {
    for (const id of ids) {
      Object.assign(playground.settings, DEFAULT_SETTINGS, findExample(id).pen, { content: "sketch", sketch: id, loop: false, quality: "high" }, changes);
      playground.applyQuality();
      playground.simulation.makePaper(playground.settings);
      playground.view = { x: 0, y: 0 };
      playground.planPerformance();
      jumpTo(playground.performance.duration + DRYING_SECONDS);

      const picture = await new Promise((resolve) => playground.canvas.toBlob(resolve, "image/jpeg", 0.94));
      const { ok } = await fetch(`${RECEIVER}/rounds/${round}/${id}`, { method: "POST", body: picture });

      if (!ok) {
        throw new Error(`The receiver did not save ${id}`);
      }

      // Lets the page answer between pictures.
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } finally {
    Object.assign(playground.settings, ownSettings);
    playground.applyQuality();
    playground.simulation.makePaper(playground.settings);
    playground.restart();
  }
}

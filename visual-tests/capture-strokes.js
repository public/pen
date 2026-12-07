// Saves a picture of separate strokes written at scan size with a fit's settings, to see tone steps and pooled ends.
// Usage in the page, at 127.0.0.1: (await import("/visual-tests/capture-strokes.js")).captureStrokes("new-film-1-refined", { recedingAngle: 10 }, "retreat-10")

import { captureFit } from "./capture-fit.js";

const SEPARATE_LETTERS = { joined: false, text: "SERENITY", letterSize: 3.1 };

export async function captureStrokes(fit, changes, roundName) {
  await captureFit(fit, changes, `${roundName}-joined`);
  await captureFit(fit, { ...SEPARATE_LETTERS, ...changes }, `${roundName}-capitals`);
}

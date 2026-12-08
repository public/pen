// Runs the cases named in the address. Open it in any browser for the numbers, or use run.js, which also saves films and stills.

import { Camera } from "./camera.js";
import { CASES } from "./cases.js";
import { InkBench } from "./ink-bench.js";

/** Changes one thing at a time. A result that moves with any of these comes from the arithmetic, not from the ink. */
const VARIATIONS = [
  { name: "usual" },
  { name: "again" },
  { name: "grid 1536", detail: 1536 },
  { name: "grid 3072", detail: 3072 },
  { name: "grid 4608", detail: 4608 },
  { name: "12 steps", steps: 12 },
  { name: "24 steps", steps: 24 },
  { name: "30 frames, 12 steps", framesPerSecond: 30, steps: 12 },
  { name: "120 frames, 6 steps", framesPerSecond: 120 },
];

const options = Object.fromEntries(new URLSearchParams(location.search));
/** A film with its own drawing, light and camera moves. */
const plan = options.plan ? await import(`./${options.plan}.js`) : null;
const root = options.source ?? "";
const USUAL = { detail: Number(options.grid ?? 2304), framesPerSecond: 60, steps: Number(options.steps ?? 6) };

async function loadSource() {
  const base = new URL(`${root}/src/`, location.origin);
  const names = ["ink-simulation", "fountain-pen", "scene-renderer", "settings"];
  const modules = await Promise.all(names.map((name) => import(new URL(`${name}.js`, base))));
  const source = Object.assign({}, ...modules);

  // Versions before r136 had only the fountain pen.
  const ballPens = "pen" in source.DEFAULT_SETTINGS ? await import(new URL("ball-pens.js", base)) : {};

  const { highlighter } = await import(new URL("highlighter.js", base));

  return { ...source, pens: [source.fountainPen, ...Object.values(ballPens), highlighter] };
}

function readSettings({ DEFAULT_SETTINGS, LOOKS }) {
  const { look = plan?.look ?? "Royal blue", set = "{}" } = options;
  const found = LOOKS.find(({ name }) => name === look);

  if (!found) {
    throw new Error(`No look called ${look}`);
  }

  const changes = JSON.parse(set);

  for (const key of Object.keys(changes)) {
    if (!(key in DEFAULT_SETTINGS)) {
      throw new Error(`No setting called ${key}`);
    }
  }

  return { ...DEFAULT_SETTINGS, ...found.values, ...plan?.settings, ...changes };
}

function readCases() {
  const names = options.only ? options.only.split(",") : Object.keys(CASES);

  for (const name of names) {
    if (!CASES[name]) {
      throw new Error(`No case called ${name}`);
    }
  }

  return names;
}

async function measureCases(bench, settings) {
  const results = [];

  for (const name of readCases().filter((one) => CASES[one].measure)) {
    const { page, draw, measure } = CASES[name];

    for (const { name: variation, ...values } of options.vary ? VARIATIONS : VARIATIONS.slice(0, 1)) {
      bench.start({ page, settings, ...USUAL, ...values });
      await draw(bench);
      results.push({ case: name, variation, cell: bench.simulation.cell, ...(await measure(bench)) });
    }
  }

  return results;
}

/** The whole playground of the version under test, standing still. It plans the writing and describes light and paper. */
async function openPlayground(settings) {
  const frame = document.createElement("iframe");

  // Decides the shape of the sheet.
  frame.style.cssText = "width: 1500px; height: 1000px";
  frame.src = `${root}/index.html`;
  document.body.append(frame);

  for (let waited = 0; !frame.contentWindow.penPlayground; waited += 50) {
    if (waited > 10_000) {
      throw new Error("The playground did not start");
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const { playground } = frame.contentWindow.penPlayground;

  playground.playing = false;
  Object.assign(playground.settings, settings, { quality: "high" });

  if (options.shape) {
    const [width, height] = options.shape.split("x").map(Number);

    playground.page = { width, height };
  } else if (plan) {
    playground.page = { ...plan.shape };
  }

  playground.planPerformance();

  return playground;
}

async function send(path, body) {
  const { ok } = await fetch(path, { method: "POST", body });

  if (!ok) {
    throw new Error(`${path} was not saved`);
  }
}

async function takePictures(bench, source, settings) {
  const playground = await openPlayground(settings);
  const stills = options.stills ? options.stills.split(",").map(Number) : [];
  const { framesPerSecond } = USUAL;
  const directed = plan?.direct(playground);
  const speed = plan?.speed ?? 1;

  for (const name of plan ? ["writing"] : readCases()) {
    const { page, filmZoom, filmSeconds, draw } = CASES[name];
    const [x, y] = (options.at ?? "0,0").split(",").map(Number);
    const view = { x, y, zoom: Number(options.zoom ?? filmZoom) };
    const filmFrames = options.film ? Math.round(Number(options.seconds ?? directed?.seconds ?? filmSeconds) * framesPerSecond) * speed : 0;
    const stillFrames = new Map(stills.map((time) => [Math.round(time * framesPerSecond) * speed, time]));
    const lastFrame = Math.max(filmFrames, ...stillFrames.keys());

    bench.onFrame = null;
    bench.start({ page: page ?? playground.page, settings, ...USUAL });

    const camera = new Camera(bench, playground, source, { view, width: Number(options.width ?? 1500), ruler: !options.plain, finer: Number(options.finer ?? 1) });
    const size = `${camera.picture.width}x${camera.picture.height}`;

    await camera.waitForRoom();

    bench.onFrame = async () => {
      const inFilm = bench.frame <= filmFrames && bench.frame % speed === 0;
      const still = stillFrames.get(bench.frame);

      if (!inFilm && still === undefined) {
        return;
      }

      if (directed) {
        Object.assign(camera, directed.shotAt(bench.frame / speed / framesPerSecond));
      }

      const pixels = camera.take();

      if (inFilm) {
        await send(`/film/${name}/${size}`, pixels);
      }

      if (still !== undefined) {
        await send(`/still/${name}/${size}/${still}`, pixels);
      }
    };

    await draw(bench, playground);
    await bench.waitUntil(lastFrame / framesPerSecond);
  }
}

async function runBench() {
  const gl = document.createElement("canvas").getContext("webgl2", { antialias: false, alpha: false });

  if (!gl) {
    throw new Error("No WebGL2 here");
  }

  const source = await loadSource();
  const bench = new InkBench(gl, source);
  const settings = readSettings(source);
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";

  if (options.film || options.stills) {
    await takePictures(bench, source, settings);

    return { gpu, settings, results: [] };
  }

  return { gpu, settings, results: await measureCases(bench, settings) };
}

const report = await runBench().catch((error) => ({ error: error.stack ?? String(error) }));

document.getElementById("report").textContent = JSON.stringify(report, null, 2);

if (options.send) {
  await fetch("/report", { method: "POST", body: JSON.stringify(report) });
}

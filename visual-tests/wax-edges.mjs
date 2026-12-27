// Draws pencil, coloured pencil and crayon, takes them before and after a change to the screen shader, and checks that the change
// left the stored wax alone and made crayon's edges sharper close up. Needs only node, git and Chrome.
//
//   node visual-tests/wax-edges.mjs [--before <commit>] [--gpu] [--quality <level>] [--scales 1,2,3]
//
// Pictures and report.json go to out/. --gpu fails if the browser draws without a graphics card, and takes both renderers.
// CHROME_PATH says where Chrome is, if it is not in a usual place.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const args = process.argv.slice(2);
const GPU = args.includes("--gpu");
const BEFORE = args.includes("--before") ? args[args.indexOf("--before") + 1] : "origin/main";
const QUALITY = args.includes("--quality") ? args[args.indexOf("--quality") + 1] : "high";
const SCALES = (args.includes("--scales") ? args[args.indexOf("--scales") + 1] : "1,2,3").split(",").map(Number);
// What differs between the two.
const SHADER_FILES = ["src/renderer/scene-renderer.js", "src/webgpu/shaders.js"];
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
// Name, pen, height on the sheet in mm. The crayons have the widest nib.
const STROKES = [
  ["pencil", { pen: "pencil", lead: "hb", nibWidth: 0.5 }, 5],
  ["pencil-blunt", { pen: "pencil", lead: "4b", nibWidth: 2 }, 2.5],
  ["coloured", { pen: "coloured-pencil", inkColor: "#c0392b", nibWidth: 1.5 }, -0.5],
  ["crayon", { pen: "crayon", wax: "artist", inkColor: "#1f5fbf", nibWidth: 3 }, -4.5],
  ["school", { pen: "crayon", wax: "school", inkColor: "#2a8a4a", nibWidth: 3 }, -9],
];
// Name, middle of the view in mm, zoom.
const VIEWS = [
  ["100", 0, -2, 1],
  ["4x", 3, -2, 4],
  ["16x-pencil", 3, 5.25, 16],
  ["16x-coloured", 3, 0.25, 16],
  ["16x-crayon", 3, -3, 16],
  ["16x-school", 3, -7.5, 16],
];

function findChrome() {
  const places = [process.env.CHROME_PATH, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"];
  const found = places.find((place) => place && existsSync(place));

  if (!found) {
    throw new Error("No Chrome found: set CHROME_PATH.");
  }

  return found;
}

/** Serves the checkout, with the shaders of another commit under /before/. */
async function serve() {
  const old = new Map(SHADER_FILES.map((file) => [`/${file}`, execFileSync("git", ["show", `${BEFORE}:${file}`], { cwd: ROOT, maxBuffer: 1 << 26 })]));
  const server = createServer(async (request, response) => {
    let path = decodeURIComponent(request.url.split("?")[0]);
    const isBefore = path.startsWith("/before/");

    path = isBefore ? path.slice("/before".length) : path;
    path = path === "/" ? "/index.html" : path;

    const file = normalize(join(ROOT, path));

    try {
      if (!file.startsWith(ROOT + sep)) {
        throw new Error("outside");
      }

      const body = (isBefore && old.get(path)) || (await readFile(file));

      response.setHeader("content-type", TYPES[extname(path)] ?? "application/octet-stream");
      response.end(body);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });

  await new Promise((done) => server.listen(0, "127.0.0.1", done));

  return { server, address: `http://127.0.0.1:${server.address().port}` };
}

/** Starts Chrome and speaks its DevTools protocol, so that nothing has to be installed. */
async function startChrome() {
  const profile = mkdtempSync(join(tmpdir(), "wax-edges-"));
  const flags = ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-proxy-server", "--hide-scrollbars", "--window-size=1280,900",
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    ...(GPU ? ["--ignore-gpu-blocklist", "--enable-gpu", "--enable-unsafe-webgpu", ...(process.platform === "linux" ? ["--use-angle=vulkan", "--enable-features=Vulkan"] : [])] : [])];
  const chrome = spawn(findChrome(), [...flags, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((found, failed) => {
    let said = "";

    chrome.stderr.on("data", (data) => {
      said += data;

      const match = said.match(/DevTools listening on (ws:\S+)/);

      if (match) {
        found(match[1]);
      }
    });
    chrome.on("exit", () => failed(new Error(`Chrome stopped:\n${said}`)));
  });
  const socket = new WebSocket(address);
  const waiting = new Map();
  const errors = [];
  let count = 0;

  await new Promise((done) => (socket.onopen = done));

  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);

    if (message.method === "Runtime.exceptionThrown") {
      errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    } else if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
      errors.push(message.params.args.map((arg) => arg.value ?? arg.description).join(" "));
    }

    const call = waiting.get(message.id);

    if (call) {
      waiting.delete(message.id);
      message.error ? call.failed(new Error(message.error.message)) : call.done(message.result);
    }
  };

  const send = (method, params = {}, sessionId) => new Promise((done, failed) => {
    waiting.set(++count, { done, failed });
    socket.send(JSON.stringify({ id: count, method, params, sessionId }));
  });

  return {
    errors,
    async open(address, scale) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });

      await send("Runtime.enable", {}, sessionId);
      await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: scale, mobile: false }, sessionId);
      await send("Page.navigate", { url: address }, sessionId);

      const run = async (code, ...values) => {
        const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: `(${code})(...${JSON.stringify(values)})`, awaitPromise: true, returnByValue: true }, sessionId);

        if (exceptionDetails) {
          throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        }

        return result.value;
      };

      return {
        run,
        async shoot(clip) {
          const { data } = await send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } }, sessionId);

          return Buffer.from(data, "base64");
        },
        close: () => send("Target.closeTarget", { targetId }),
      };
    },
    async stop() {
      socket.close();
      const gone = new Promise((done) => chrome.on("exit", done));
      chrome.kill();
      await gone;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

async function until(page, code, seconds = 600) {
  for (let waited = 0; waited < seconds; waited += 1) {
    if (await page.run(code).catch(() => false)) {
      return;
    }

    await sleep(1000);
  }

  throw new Error(`Timed out waiting for ${code}`);
}

/** Every stroke along the same points with the same pressures, so that two versions store the same. */
async function drawStroke(values, y) {
  const playground = window.penPlayground.playground;
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  const base = location.pathname.startsWith("/before/") ? "/before" : "";
  const { PENS } = await import(`${base}/src/simulation/pens.js`);

  playground.applyPen({ values });
  Object.assign(playground, { blank: false, sheetContent: { content: "freehand" }, playing: true, medium: PENS[values.pen], lastMedium: PENS[values.pen], tool: null, lastTool: null });
  playground.toolSettings = playground.settings;
  playground.beginFreehandStroke();

  const at = (step) => [-11 + (22 * step) / 80, y + 0.35 * Math.sin((step / 80) * 9)];

  for (let step = 0; step < 80; step++) {
    const [fromX, fromY] = at(step);
    const [toX, toY] = at(step + 1);

    // From a light touch to a hard one.
    playground.putPenDown(fromX, fromY, toX, toY, 1 / 60, 0.25 + (0.7 * step) / 80);

    if (step % 4 === 3) {
      await frame();
    }
  }

  for (let count = 0; count < 12; count++) {
    await frame();
  }
}

/** A number that changes with any change in the stored wax, and its total thickness. Only WebGL can be read at once. */
function readWax() {
  const { gl, simulation } = window.penPlayground.playground;
  const { kept } = simulation.wax;
  const values = new Float32Array(simulation.width * simulation.height * 4);
  let thickness = 0;
  let mark = 2166136261;

  gl.bindFramebuffer(gl.FRAMEBUFFER, kept.target.framebuffer);

  for (const attachment of [0, 1]) {
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + attachment);
    gl.readPixels(0, 0, simulation.width, simulation.height, gl.RGBA, gl.FLOAT, values);

    for (const word of new Uint32Array(values.buffer)) {
      mark = Math.imul(mark ^ word, 16777619) >>> 0;
    }

    for (let index = 3; attachment === 0 && index < values.length; index += 4) {
      thickness += values[index];
    }
  }

  gl.readBuffer(gl.COLOR_ATTACHMENT0);

  return { mark, thickness };
}

/** Smudges and rubs the strokes, takes both back and does them again, then saves and reopens. Says what the stored wax was at each step. */
async function editWax(readWax) {
  const playground = window.penPlayground.playground;
  const { PENS } = await import(`${location.pathname.startsWith("/before/") ? "/before" : ""}/src/simulation/pens.js`);
  const read = (0, eval)(`(${readWax})`);
  const frames = async (count) => {
    for (let index = 0; index < count; index++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  };
  const states = { drawn: read() };

  // The strokes above took no snapshot for undo, as a pointer's would, so what is kept is of the sheet before them.
  playground.resetHistoryTiles();

  for (const [pen, x] of [["smudge", -4], ["eraser", 4]]) {
    playground.rememberHistory({ coalesce: false });
    playground.applyPen({ values: { pen, wetRadius: 2, wetStrength: 0.7 } });
    Object.assign(playground, { medium: PENS[pen], lastMedium: PENS[pen], tool: null, lastTool: null });
    playground.toolSettings = playground.settings;
    playground.beginFreehandStroke();

    for (let step = 0; step < 30; step++) {
      playground.putPenDown(x + step * 0.07, -8 + step * 0.45, x + (step + 1) * 0.07, -8 + (step + 1) * 0.45, 1 / 60, 0.8);
      if (step % 6 === 5) {
        await frames(1);
      }
    }

    await frames(6);
  }

  states.edited = read();

  for (const [name, turn] of [["undone", "undo"], ["redone", "redo"]]) {
    for (let count = 0; count < 2; count++) {
      playground[turn]();

      // An older step is made again from the recording, over several frames.
      do {
        await frames(2);
      } while (playground.busy || playground.historyProgress !== null);
    }

    states[name] = read();
  }

  const drawing = playground.takeDrawing({ withInk: true });

  await playground.openDrawing(drawing);
  await frames(8);
  states.reopened = read();

  return states;
}

/** Puts the view somewhere, and says where on the page the middle of the sheet's picture is. */
function look(x, y, zoom) {
  const playground = window.penPlayground.playground;

  playground.settings.follow = false;
  playground.change("zoom", zoom);
  playground.view = { x, y };
  Object.assign(playground.shownView, { x, y, zoom });
  playground.redrawAll = true;
  playground.needsDrawing = true;

  const box = playground.canvas.getBoundingClientRect();

  // Left of the middle, clear of the settings.
  return { x: box.x + box.width / 2 - 380, y: box.y + box.height / 2 - 220, width: 640, height: 440 };
}

/** The middle time in ms of redrawing the whole view, waiting for the graphics card. */
async function timeFrames() {
  const playground = window.penPlayground.playground;
  const { gl } = playground;
  const times = [];

  for (let count = 0; count < 9; count++) {
    const start = performance.now();

    playground.redrawAll = true;
    playground.draw();

    if (gl.isWebGpu) {
      await gl.device.queue.onSubmittedWorkDone();
    } else {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }

    times.push(performance.now() - start);
  }

  return times.sort((one, other) => one - other)[4];
}

/**
 * How soft the edges in a picture are: of the pixels that are not paper, the share that are neither paper nor full colour. Going by
 * how far a pixel is from grey, which holds for coloured strokes on this paper.
 */
async function measureSoftness(picture) {
  const image = new Image();

  image.src = `data:image/png;base64,${picture}`;
  await image.decode();

  const canvas = document.createElement("canvas");

  Object.assign(canvas, { width: image.width, height: image.height });

  const context = canvas.getContext("2d");

  context.drawImage(image, 0, 0);

  // The lower half holds the stroke's edge and body; above it lies bare paper and the next stroke.
  const data = context.getImageData(0, image.height / 2, image.width, image.height / 2).data;
  const colours = [];

  for (let index = 0; index < data.length; index += 4) {
    colours.push(Math.max(data[index], data[index + 1], data[index + 2]) - Math.min(data[index], data[index + 1], data[index + 2]));
  }

  // The stroke's own full colour, which a clear wax never reaches as strongly as an opaque one.
  const full = [...colours].sort((one, other) => one - other)[Math.floor(colours.length * 0.95)];
  const marked = colours.filter((colour) => colour > 0.25 * full).length;
  const between = colours.filter((colour) => colour > 0.25 * full && colour < 0.75 * full).length;

  return between / Math.max(1, marked);
}

mkdirSync(OUT, { recursive: true });

const { server, address } = await serve();
const chrome = await startChrome();
const report = { before: BEFORE, runs: [] };
const problems = [];

try {
  // Low is where automatic quality stays if someone draws at once, and there a cell is larger than a screen pixel even at 100%.
  const settings = (GPU ? ["webgl", "webgpu"] : ["webgl"]).flatMap((renderer) => (args.includes("--quality") || !GPU ? [QUALITY] : ["high", "low"])
    .flatMap((quality) => SCALES.map((scale) => ({ renderer, quality, scale }))));

  for (const { renderer, quality, scale } of settings) {
    {
      const wax = {};
      const softness = {};

      for (const version of ["before", "after"]) {
        const page = await chrome.open(`${address}/${version === "before" ? "before/" : ""}#renderer=${renderer}`, scale);

        await until(page, "() => window.penPlayground && document.getElementById('compiling').offsetParent === null");

        const card = await page.run(`() => { const gl = document.createElement("canvas").getContext("webgl2"); const info = gl?.getExtension("WEBGL_debug_renderer_info"); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown"; }`);
        const used = await page.run(`() => window.penPlayground.playground.gl.isWebGpu ? "webgpu" : "webgl"`);

        if (GPU && (/swiftshader|llvmpipe|software/i.test(card) || used !== renderer)) {
          throw new Error(`Drew with ${used} on ${card}, not with ${renderer} on a graphics card.`);
        }

        await page.run(`(quality) => window.penPlayground.playground.change("quality", quality)`, quality);
        await sleep(3000);

        for (const [, values, y] of STROKES) {
          await page.run(drawStroke, values, y);
          await sleep(1500);
        }

        await sleep(3000);

        if (renderer === "webgl") {
          wax[version] = await page.run(readWax);
        }

        const run = { renderer, quality, scale, version, card, wax: wax[version], frameMs: {} };

        for (const [name, x, y, zoom] of VIEWS) {
          const clip = await page.run(look, x, y, zoom);

          await sleep(GPU ? 2000 : 8000);
          await until(page, "() => !window.penPlayground.playground.needsDrawing", 60);

          const picture = await page.shoot(clip);

          writeFileSync(join(OUT, `${renderer}-${quality}-dpr${scale}-${name}-${version}.png`), picture);

          if (name.startsWith("16x-") && name !== "16x-pencil") {
            softness[`${version} ${name}`] = await page.run(measureSoftness, picture.toString("base64"));
          }

          if (name === "4x" || name === "16x-crayon") {
            run.frameMs[name] = await page.run(timeFrames);
          }

          console.log(`${renderer} ${quality} dpr ${scale} ${version} ${name}`);
        }

        if (renderer === "webgl" && scale === 1) {
          // From afar, where a frame costs least.
          await page.run(look, 0, -2, 1);

          const states = await page.run(editWax, readWax.toString());
          const same = (one, other) => states[one].mark === states[other].mark;

          run.edits = states;

          if (same("drawn", "edited") || !same("drawn", "undone") || !same("edited", "redone") || !same("edited", "reopened")) {
            problems.push(`${renderer} ${quality} ${version}: smudging, erasing, undo, redo or reopening went wrong: ${JSON.stringify(states)}`);
          }

          if (version === "before") {
            wax.edits = states;
          } else if (JSON.stringify(wax.edits) !== JSON.stringify(states)) {
            problems.push(`${renderer} ${quality}: after editing, the stored wax differs from before the change`);
          }
        }

        report.runs.push(run);
        await page.close();
      }

      if (wax.before && (wax.before.mark !== wax.after.mark || !(wax.after.thickness > 0))) {
        problems.push(`${renderer} ${quality} dpr ${scale}: the stored wax differs: ${JSON.stringify(wax)}`);
      }

      for (const name of ["16x-coloured", "16x-crayon", "16x-school"]) {
        const [was, is] = [softness[`before ${name}`], softness[`after ${name}`]];

        report.runs.at(-1)[`softness ${name}`] = { before: was, after: is };

        // Below High a cell is only a little finer than the pixels at some ratios, and there is less to sharpen.
        if (quality === "high" && !(is < was * 0.7)) {
          problems.push(`${renderer} ${quality} dpr ${scale} ${name}: edges are not sharper (${was.toFixed(3)} before, ${is.toFixed(3)} after)`);
        }
      }
    }
  }
} finally {
  await chrome.stop();
  server.close();
}

problems.push(...chrome.errors);
writeFileSync(join(OUT, "report.json"), `${JSON.stringify({ ...report, problems }, null, 2)}\n`);
console.log(JSON.stringify(report.runs, null, 1));

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

console.log("OK: the stored wax is the same and close-up edges are sharper.");

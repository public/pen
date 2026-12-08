// Measures the ink itself, without the playground around it. Needs Node and Playwright's headless Chromium, and nothing installed here.
//
//   node visual-tests/ink-bench/run.js                                     every case
//   node visual-tests/ink-bench/run.js --only line --look "Cheap notepad"
//   node visual-tests/ink-bench/run.js --set '{"absorbency":0.5}'
//   node visual-tests/ink-bench/run.js --grid 4608 --steps 24              cells across 148 mm, and ink steps in a frame
//   node visual-tests/ink-bench/run.js --vary                              also with other grids, time steps and frame rates
//   node visual-tests/ink-bench/run.js --source visual-tests/versions/r135 the ink of another version
//   node visual-tests/ink-bench/run.js --json                              everything, with the dye across the line
//
// Films at 60 frames a second and stills, with one frame of ink to each picture, however long it takes to draw. Needs ffmpeg.
//
//   node visual-tests/ink-bench/run.js --film                              each case, in visual-tests/rounds/ink-bench
//   node visual-tests/ink-bench/run.js --film --only writing --set '{"text":"Wet ink"}' --seconds 6
//   node visual-tests/ink-bench/run.js --stills 0.2,1,5 --only drop        at these seconds from the start
//   --zoom 4 --at 2,0 --width 1500 --out folder                            view in mm from the middle, and pixels across
//   --shape 132x99 --finer 2 --plain                                       sheet in mm, drawn at twice the size and shrunk, no ruler
//   --plan pelican-film                                                    a film with its own drawing, light and camera moves

import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { PictureFiles } from "./picture-files.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const TYPES = { ".css": "text/css", ".html": "text/html", ".js": "text/javascript" };
const LONGEST_RUN_MS = 5 * 60 * 1000;
const LONGEST_FILM_MS = 60 * 60 * 1000;

async function findBrowser() {
  if (process.env.CHROMIUM) {
    return process.env.CHROMIUM;
  }

  const cache = path.join(homedir(), "Library/Caches/ms-playwright");
  const versions = (await readdir(cache).catch(() => [])).filter((name) => name.startsWith("chromium_headless_shell-"));

  if (versions.length === 0) {
    throw new Error("No headless Chromium found. Set CHROMIUM to one.");
  }

  versions.sort((first, second) => Number(second.split("-")[1]) - Number(first.split("-")[1]));

  return path.join(cache, versions[0], "chrome-headless-shell-mac-arm64/chrome-headless-shell");
}

async function readBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

/** Serves the bench, and the version under test at /source, which may lie in another folder. */
function serve(source, pictures, onReport) {
  async function receive(pathname, body) {
    const [, kind, name, size, time] = pathname.split("/");

    if (kind === "report") {
      onReport(JSON.parse(body.toString()));
    } else if (kind === "film") {
      await pictures.addFrame(name, size, body);
    } else if (kind === "still") {
      await pictures.saveStill(name, size, time, body);
    } else {
      throw new Error(`Nothing is saved at ${pathname}`);
    }
  }

  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");

    if (request.method === "POST") {
      try {
        await receive(pathname, await readBody(request));
      } catch (error) {
        console.error(error.message);
        response.statusCode = 500;
      }

      response.end();
      return;
    }

    const fromSource = pathname.startsWith("/source/");
    const folder = fromSource ? source : ROOT;
    const file = path.join(folder, decodeURIComponent(fromSource ? pathname.slice("/source".length) : pathname));

    try {
      const content = await readFile(file);

      response.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
      response.end(content);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
}

async function runInBrowser(source, pictures, query) {
  const browserPath = await findBrowser();
  const profile = await mkdtemp(path.join(tmpdir(), "ink-bench-"));
  const { promise, resolve, reject } = Promise.withResolvers();
  const server = serve(source, pictures, resolve);

  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));

  const address = `http://127.0.0.1:${server.address().port}/visual-tests/ink-bench/index.html?${query}`;
  const browser = spawn(browserPath, ["--use-angle=metal", "--remote-debugging-port=0", `--user-data-dir=${profile}`, address], { stdio: "ignore" });
  const closed = new Promise((done) => browser.once("close", done));
  const timer = setTimeout(() => reject(new Error("The bench took too long")), query.has("film") ? LONGEST_FILM_MS : LONGEST_RUN_MS);

  browser.once("error", reject);
  closed.then(() => reject(new Error("The browser closed before the bench finished")));

  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    browser.kill();
    server.closeAllConnections();
    server.close();

    if (browser.pid) {
      await closed;
    }

    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

function printTables(results) {
  for (const name of new Set(results.map((result) => result.case))) {
    const rows = {};

    for (const { case: ownCase, variation, profile, ...values } of results) {
      if (ownCase === name) {
        rows[variation] = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === null ? "never" : Number(value.toPrecision(4))]));
      }
    }

    console.log(`\n${name}`);
    console.table(rows);
  }
}

const { values: options } = parseArgs({
  options: {
    only: { type: "string" },
    look: { type: "string" },
    set: { type: "string" },
    vary: { type: "boolean" },
    grid: { type: "string" },
    steps: { type: "string" },
    source: { type: "string" },
    json: { type: "boolean" },
    film: { type: "boolean" },
    seconds: { type: "string" },
    stills: { type: "string" },
    zoom: { type: "string" },
    at: { type: "string" },
    width: { type: "string" },
    shape: { type: "string" },
    plan: { type: "string" },
    finer: { type: "string" },
    plain: { type: "boolean" },
    out: { type: "string", default: path.join(ROOT, "visual-tests/rounds/ink-bench") },
  },
});

const query = new URLSearchParams({ send: "1", source: "/source" });

for (const key of ["only", "look", "set", "vary", "grid", "steps", "film", "seconds", "stills", "zoom", "at", "width", "shape", "plan", "finer", "plain"]) {
  if (options[key]) {
    query.set(key, options[key]);
  }
}

const label = (options.plan ?? options.look ?? "Royal blue").toLowerCase().replaceAll(/[^a-z]+/g, "-");
const pictures = new PictureFiles(path.resolve(options.out), label);
const report = await runInBrowser(options.source ? path.resolve(options.source) : ROOT, pictures, query);
const saved = await pictures.finish();

if (report.error) {
  console.error(report.error);
  process.exitCode = 1;
} else if (options.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log([report.gpu, ...saved].join("\n"));
  printTables(report.results);
}

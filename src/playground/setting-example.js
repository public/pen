import { layOutHandwriting, listWords } from "../hand/handwriting.js";
import { layOutHighlights } from "../hand/highlight-sweeps.js";
import { SAMPLES_PER_SECOND, createTremor, performPaths } from "../hand/pen-motion.js";
import { createPenPath } from "../hand/pen-path.js";
import { describeScene } from "../renderer/scene-description.js";
import { SceneRenderer } from "../renderer/scene-renderer.js";
import { describeWordHighlighter, nameNib } from "../simulation/felt-nib.js";
import { highlighter } from "../simulation/highlighter.js";
import { describeInkPhysics } from "../simulation/ink-properties.js";
import { InkSimulation } from "../simulation/ink-simulation.js";
import { findFootprint, putPenDown } from "../simulation/pen-contact.js";
import { PENS } from "../simulation/pens.js";
import { CONTROL_GROUPS, formatValue } from "./control-groups.js";
import { EXAMPLE_SCENES } from "./example-scenes.js";
import { DEFAULT_SETTINGS } from "./settings.js";

const PICTURE = { width: 232, height: 68 };
const SEED = 7;
const STEPS_PER_FRAME = 6;
const A6_WIDTH_MM = 148;
const SCATTER_TAPS = 8;
/** Large enough that handwriting is never shrunk to fit. */
const ROOMY_PAGE = { width: 1000, height: 1000 };

const WRITING_SPEED = 1.5;
const DRYING_SPEED = 8;
const LONGEST_DRYING = 24;
const SECONDS_BEFORE_HIGHLIGHTING = 12;
const HOLD_SECONDS = 2.5;
const SHORTEST_FRAME_MS = 30;

/** Some labels only make sense under the heading of their group. */
const CLEARER_LABELS = { lightElevation: "Light height", nibWidth: "Nib width" };

/** These compare the colours or pens themselves. */
const ABOUT_COLORS = new Set(["pen", "inkColor", "paperColor", "opacity"]);
/** With less flow than this, a pen only leaves dents. */
const DRY_PEN = 0.02;
const PLAIN_WORDS = { inkColor: "blue ink", paperColor: "pale paper" };

const controls = new Map(CONTROL_GROUPS.flatMap((group) => group.controls).map((control) => [control.key, control]));

let studio = null;

/** One small canvas draws every example, and is made the first time one is needed. */
function openStudio() {
  if (studio && !studio.gl.isContextLost()) {
    return studio;
  }

  const canvas = new OffscreenCanvas(PICTURE.width, PICTURE.height);
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });

  if (!gl) {
    // The examples are made by the simulation. Without WebGL2, as in the SVG preview, their help text still shows.
    return null;
  }

  studio = { canvas, gl, renderer: new SceneRenderer(gl, () => {}), simulations: [] };

  return studio;
}

function describeValue(control, value) {
  if (control.type === "toggle") {
    return value ? "On" : "Off";
  }

  if (control.type === "choice") {
    return control.options.find(([option]) => option === value)[1];
  }

  return formatValue(control, value);
}

function measureColorDistance(one, other) {
  return Math.hypot(...[1, 3, 5].map((start) => parseInt(one.slice(start, start + 2), 16) - parseInt(other.slice(start, start + 2), 16)));
}

/** The values to compare, with the current one in place of whichever is nearest to it. */
function chooseValues(control, scene, current) {
  if (control.type === "choice") {
    return control.options.map(([value]) => value).filter((value) => value === current || (scene.samples?.includes(value) ?? true));
  }

  if (control.type === "toggle") {
    return [false, true];
  }

  if (control.type === "color") {
    const unlike = scene.samples.toSorted((one, other) => measureColorDistance(other, current) - measureColorDistance(one, current));

    return [current, ...unlike.slice(0, 2)];
  }

  const values = scene.samples ?? [control.min, (control.min + control.max) / 2, control.max];
  const distances = values.map((value) => Math.abs(value - current));
  const nearest = distances.indexOf(Math.min(...distances));

  return values.map((value, index) => (index === nearest ? current : value));
}

function measureBrightness(color) {
  return [1, 3, 5].reduce((sum, start) => sum + parseInt(color.slice(start, start + 2), 16) / 255, 0) / 3;
}

/** Only gel ink shows on dark paper, and no ink shows on paper of its own brightness. */
function keepInkVisible(scene, settings, changes) {
  const { pen, paperColor, inkColor } = { ...settings, ...changes };
  const needsPalePaper = pen !== "gel" || scene.draw === "nothing" || scene.draw === "highlight" || scene.filter;

  if (needsPalePaper && !scene.set?.paperColor && measureBrightness(paperColor) < 0.5) {
    changes.paperColor = DEFAULT_SETTINGS.paperColor;
  }

  if (scene.draw !== "nothing" && !scene.embosses && scene.set?.flow !== 0 && Math.abs(measureBrightness(changes.paperColor ?? paperColor) - measureBrightness(inkColor)) < 0.2) {
    changes.inkColor = DEFAULT_SETTINGS.inkColor;
  }
}

/** Other settings the example changes so that this one shows. */
function findChanges(control, scene, settings) {
  const changes = { ...scene.set };

  for (const [key, value] of Object.entries(scene.needs ?? {})) {
    if (typeof value === "number" ? settings[key] < value : settings[key] !== value) {
      changes[key] = value;
    }
  }

  // These show what a pen that writes does. A highlighter has hardly any of it, and an embossing tool has no ink.
  if (control.key !== "pen" && scene.draw !== "nothing" && !scene.embosses && ["highlighter", "embossing-tool"].includes(changes.pen ?? settings.pen)) {
    changes.pen = "fountain-pen";
  }

  // Dry tools follow only a few of these.
  const follows = { pencil: ["pen", "lead", "nibWidth"], "coloured-pencil": ["pen", "nibWidth", "inkColor"], crayon: ["pen", "wax", "nibWidth", "inkColor"] }[changes.pen ?? settings.pen];

  if (follows && !follows.includes(control.key) && scene.draw !== "nothing") {
    changes.pen = "fountain-pen";
  }

  if (scene.liquidInk && (changes.pen ?? settings.pen) === "gel") {
    changes.pen = "fountain-pen";
  }

  if (scene.draw !== "nothing" && control.key !== "flow" && (changes.flow ?? settings.flow) < DRY_PEN && scene.set?.flow !== 0) {
    changes.flow = DEFAULT_SETTINGS.flow;
  }

  if (!ABOUT_COLORS.has(control.key)) {
    keepInkVisible(scene, settings, changes);
  }

  delete changes[control.key];

  for (const [key, value] of Object.entries(changes)) {
    if (settings[key] === value) {
      delete changes[key];
    }
  }

  return changes;
}

function drawWave(page) {
  const points = [];

  for (let step = 0; step <= 12; step += 1) {
    const share = step / 12;

    points.push({ x: (share - 0.5) * page.width * 0.84, y: Math.sin(share * Math.PI * 3) * page.height * 0.24 });
  }

  return [createPenPath(points, { detail: page.height * 0.5 })];
}

function drawCircle(page) {
  const radius = page.height * 0.36;
  const paths = [];

  for (const middle of [-0.3, 0, 0.3]) {
    const points = [];

    for (let step = 0; step <= 16; step += 1) {
      const angle = Math.PI / 2 + (step / 16) * Math.PI * 2;

      points.push({ x: middle * page.width + Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }

    paths.push(createPenPath(points, { detail: radius * 2, pressureSeed: 3 + paths.length, isDrawing: true }));
  }

  return paths;
}

/** What the pens do: first the writing, then the highlighter if there is one. */
function planMarks(scene, settings, page) {
  if (scene.draw === "wave") {
    return [{ medium: PENS[settings.pen], performance: performPaths(drawWave(page), settings, page, SEED) }];
  }

  if (scene.draw === "nothing") {
    return [];
  }

  if (scene.draw === "circle") {
    return [{ medium: PENS[settings.pen], performance: performPaths(drawCircle(page), settings, page, SEED) }];
  }

  const paths = layOutHandwriting(scene.text ?? "wet ink", settings, ROOMY_PAGE, SEED);

  if (!scene.tall) {
    // Tall letters reach further up than any letter here reaches down.
    for (const path of paths) {
      path.ys = path.ys.map((y) => y - settings.letterSize * 0.25);
    }

    for (const word of listWords(paths)) {
      word.baseline -= settings.letterSize * 0.25;
    }
  }

  const marks = [{ medium: PENS[settings.pen], performance: performPaths(paths, settings, page, SEED) }];

  if (scene.draw === "highlight" && settings.highlightWords) {
    const sweeps = layOutHighlights(listWords(paths), settings, SEED);
    const steadyHand = { ...settings, pace: settings.pace * 0.6, pressureVariation: 0, looseness: 0 };

    marks.push({ medium: highlighter, settings: { ...settings, ...describeWordHighlighter(settings) }, performance: performPaths(sweeps, steadyHand, page, SEED + 1), wait: SECONDS_BEFORE_HIGHLIGHTING });
  }

  return marks;
}

/** One value of the setting: its own sheet, pen and picture. */
class Sample {
  constructor(simulation, scene, settings, page, detail, picture) {
    this.simulation = simulation;
    this.settings = settings;
    this.longestDrying = scene.dry ?? LONGEST_DRYING;
    this.physics = describeInkPhysics(settings);
    this.scene = describeScene(settings, { view: { x: 0, y: 0, zoom: 1 }, scatterTaps: SCATTER_TAPS });
    this.marks = planMarks(scene, settings, page);
    this.tremor = createTremor(SEED);
    this.context = picture.getContext("bitmaprenderer", { alpha: false });

    simulation.setSheet(page, detail);
    simulation.makePaper(settings);
    this.restart();
  }

  restart() {
    this.simulation.clear();
    this.mark = 0;
    this.time = 0;
    this.waited = 0;
    this.dried = 0;
  }

  get drawing() {
    return this.mark < this.marks.length;
  }

  get finished() {
    return !this.drawing && this.dried >= this.longestDrying;
  }

  movePen({ medium, performance, settings: markSettings }, seconds) {
    const { x, y, height, pressure, duration } = performance;
    const { simulation } = this;
    const settings = markSettings ?? this.settings;
    const end = Math.min(duration, this.time + seconds);
    const last = Math.min(x.length - 1, Math.round(end * SAMPLES_PER_SECOND));

    for (let index = Math.round(this.time * SAMPLES_PER_SECOND); index < last; index += 1) {
      if (height[index] > 0 || height[index + 1] > 0) {
        continue;
      }

      const before = this.tremor(index / SAMPLES_PER_SECOND, settings.tremor);
      const after = this.tremor((index + 1) / SAMPLES_PER_SECOND, settings.tremor);
      const from = { x: x[index] + before.x, y: y[index] + before.y };
      const to = { x: x[index + 1] + after.x, y: y[index + 1] + after.y };

      putPenDown(simulation, findFootprint(medium, settings, pressure[index + 1], 0), from, to, 1 / SAMPLES_PER_SECOND, pressure[index + 1]);
    }

    this.time = end;

    if (end >= duration) {
      this.mark += 1;
      this.time = 0;
      this.waited = 0;
    }
  }

  advance(seconds) {
    if (this.marks.length === 0) {
      this.dried = this.longestDrying;
      return;
    }

    const mark = this.marks[Math.min(this.mark, this.marks.length - 1)];
    const waiting = this.drawing && this.waited < (mark.wait ?? 0);
    const speed = this.drawing && !waiting ? WRITING_SPEED : Math.max(1, Math.min(DRYING_SPEED, this.longestDrying / 2));
    const scaled = seconds * speed;

    if (waiting) {
      this.waited += scaled;
    } else if (this.drawing) {
      this.movePen(mark, scaled);
    } else {
      this.dried += scaled;
    }

    this.simulation.advance(scaled, Math.min(STEPS_PER_FRAME * 4, STEPS_PER_FRAME * Math.max(1, (scaled * 60) / 1.5)), this.physics, mark.medium.delivery(mark.settings ?? this.settings));
  }

  draw({ canvas, renderer }) {
    this.simulation.updateOptics(null, this.settings);
    renderer.draw(this.simulation, this.scene, "everything", null);
    // Hands the picture over without copying it, as a copy makes the page wait for the graphics card.
    this.context.transferFromImageBitmap(canvas.transferToImageBitmap());
  }
}

function nameValue(control, scene, value, isCurrent) {
  if (control.type === "color") {
    return isCurrent ? "" : scene.names[scene.samples.indexOf(value)];
  }

  return describeValue(control, value);
}

function createRow(name, isCurrent, filter = "") {
  const row = document.createElement("div");
  const label = document.createElement("span");
  const picture = document.createElement("canvas");
  const scale = Math.min(2, window.devicePixelRatio || 1);

  row.className = isCurrent ? "example-row example-now" : "example-row";
  picture.style.filter = filter;
  picture.width = Math.round(PICTURE.width * scale);
  picture.height = Math.round(PICTURE.height * scale);
  label.textContent = name;

  if (isCurrent) {
    const now = document.createElement("b");
    now.textContent = "Now";
    label.prepend(now);
  }

  row.append(label, picture);

  return { row, picture };
}

/** Says what else the example changed, or null when everything else is as you have it. */
function describeChanges(scene, changes) {
  const parts = [];

  for (const [key, value] of Object.entries(changes)) {
    const coveredByNote = scene.note && key !== "pen" && (key in (scene.set ?? {}) || key in (scene.needs ?? {}));

    if (key === "highlightWords" || coveredByNote) {
      continue;
    }

    const label = CLEARER_LABELS[key] ?? controls.get(key).label;

    if (key === "pen") {
      parts.push(`a ${describeValue(controls.get(key), value).toLowerCase()}`);
      continue;
    }

    parts.push(PLAIN_WORDS[key] ?? `${label.toLowerCase()} ${describeValue(controls.get(key), value)}`);
  }

  if (scene.note) {
    parts.push(scene.note);
  }

  return parts.length > 0 ? `Shown with ${parts.join(", ")}` : null;
}

/** Draws the same marks with a setting low, as it is now, and high. Returns null when there is nothing to show. */
export function showSettingExample(control, settings) {
  const scene = EXAMPLE_SCENES[control.key];
  const tools = scene && openStudio();

  if (!tools) {
    return null;
  }

  const element = document.createElement("div");
  const changes = findChanges(control, scene, settings);
  const common = { ...settings, ...changes, surface: "paper" };
  const aspect = PICTURE.width / PICTURE.height;
  const letterSize = Math.max(3, common.nibWidth * 4.5);
  const nibScale = scene.lifeSize ? 1 : Math.max(1, common.nibWidth / 0.6);
  const across = scene.across ? scene.across * nibScale : letterSize * (scene.tall ?? 3.3) * aspect;
  const page = { width: across, height: across / aspect };
  const values = chooseValues(control, scene, settings[control.key]);
  const samples = [];
  let frameRequest = 0;
  let previous = null;
  let held = 0;

  element.className = "example";

  const rows = values.map((value) => createRow(nameValue(control, scene, value, value === settings[control.key]), value === settings[control.key], scene.filter));

  element.append(...rows.map(({ row }) => row));

  const changesNote = describeChanges(scene, changes);

  if (changesNote) {
    const note = document.createElement("p");
    note.textContent = changesNote;
    element.append(note);
  }

  function prepare() {
    const { canvas, gl, simulations } = tools;
    const { width, height } = rows[0].picture;
    // About one ink cell to each pixel and a half, and never coarser than the playground at high quality.
    const detail = Math.min(6144, Math.max(2304, Math.round((A6_WIDTH_MM / page.width) * (width / 1.5))));

    canvas.width = width;
    canvas.height = height;

    for (const [index, value] of values.entries()) {
      simulations[index] ??= new InkSimulation(gl);

      const own = control.key === "pen" ? nameNib({ ...common, letterSize, pen: value, tipThickness: undefined }) : { ...common, letterSize, [control.key]: value };

      samples.push(new Sample(simulations[index], scene, own, page, detail, rows[index].picture));
    }
  }

  function tick(now) {
    frameRequest = requestAnimationFrame(tick);

    if (samples.length === 0) {
      prepare();
    }

    previous ??= now;

    // Half the usual rate is smooth enough at this size, and leaves the time to the drawing itself.
    if (now - previous < SHORTEST_FRAME_MS) {
      return;
    }

    const seconds = Math.min(0.05, (now - previous) / 1000);

    previous = now;

    if (samples.every((sample) => sample.finished)) {
      held += seconds;
      element.dataset.finished = "true";

      if (held < HOLD_SECONDS) {
        return;
      }

      held = 0;

      for (const sample of samples) {
        sample.restart();
      }
    }

    for (const sample of samples) {
      if (!sample.finished) {
        sample.advance(seconds);
        sample.draw(tools);
      }
    }
  }

  frameRequest = requestAnimationFrame(tick);

  return { element, stop: () => cancelAnimationFrame(frameRequest) };
}

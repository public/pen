/**
 * Reads the lines out of G-code, for a file that another program made for a plotter. It gives what svg-lines.js gives: a paper with
 * layers, one for each pen. Machines lift their pens in different ways, so what counts as down is found from the whole file.
 */
const INCH = 25.4;
/** How far an arc may be from the straight steps it becomes, in mm. */
const ARC_TOLERANCE = 0.02;
/** The paper left around the lines, when the file does not say how large the paper is. */
const MARGIN = 10;
const USUAL_COLOUR = "#1c1c1c";

/** The points of an arc after its start. `arc` has the middle as i and j from the start, or a radius r. */
function followArc(from, to, { i, j, r }, clockwise) {
  let middleX = from.x + (i ?? 0);
  let middleY = from.y + (j ?? 0);

  if (r !== undefined) {
    const acrossX = to.x - from.x;
    const acrossY = to.y - from.y;
    const across = Math.hypot(acrossX, acrossY);

    if (across === 0) {
      return [to];
    }

    const away = Math.sqrt(Math.max(0, r * r - (across * across) / 4)) * (clockwise === r > 0 ? -1 : 1);

    middleX = (from.x + to.x) / 2 - (acrossY / across) * away;
    middleY = (from.y + to.y) / 2 + (acrossX / across) * away;
  }

  const radius = Math.hypot(from.x - middleX, from.y - middleY);
  const start = Math.atan2(from.y - middleY, from.x - middleX);
  let turn = Math.atan2(to.y - middleY, to.x - middleX) - start;

  if (!(radius > 0)) {
    return [to];
  }

  // Ending where it starts is a whole circle.
  if (clockwise) {
    turn -= turn >= -1e-9 ? Math.PI * 2 : 0;
  } else {
    turn += turn <= 1e-9 ? Math.PI * 2 : 0;
  }

  const step = 2 * Math.acos(Math.max(0.5, 1 - ARC_TOLERANCE / radius));
  const count = Math.max(1, Math.ceil(Math.abs(turn) / step));
  const points = [];

  for (let index = 1; index < count; index += 1) {
    const angle = start + (turn * index) / count;

    points.push({ x: middleX + radius * Math.cos(angle), y: middleY + radius * Math.sin(angle) });
  }

  return [...points, to];
}

/** Follows the machine through the file. Each step says where it went, and how the pen was. */
function followMachine(source) {
  const steps = [];
  const layers = new Map([["", { name: "", color: USUAL_COLOUR, lines: [] }]]);
  let paper = null;
  let layer = "";
  let isPenNamed = false;
  let place = { x: 0, y: 0 };
  let z = null;
  let motion = 0;
  let unit = 1;
  let relative = false;
  let spindle = false;
  let power = null;
  let stops = 0;

  const isOn = () => spindle && power !== 0;

  function useLayer(key, name, color = USUAL_COLOUR) {
    layer = key;

    if (!layers.has(key)) {
      layers.set(key, { name, color, lines: [] });
    }
  }

  for (const text of source.split(/\r?\n/)) {
    const remark = text.match(/;(.*)$/)?.[1].trim() ?? "";
    const size = remark.match(/^Paper: ([\d.]+) x ([\d.]+) mm$/);
    const pen = remark.match(/^(Pen \d+)\b(.*)$/);

    // Pen writes these itself.
    if (size && Number(size[1]) > 0 && Number(size[2]) > 0) {
      paper = { width: Number(size[1]), height: Number(size[2]) };
    } else if (pen) {
      useLayer(pen[1], pen[1], pen[2].match(/#[0-9a-f]{6}\b/i)?.[0].toLowerCase());
      isPenNamed = true;
    }

    const words = {};
    const codes = [];

    for (const [, letter, number] of text.replace(/;.*$/, "").replace(/\([^)]*\)/g, " ").matchAll(/([a-z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/gi)) {
      const name = letter.toLowerCase();

      if (name === "g" || name === "m") {
        codes.push(`${name}${Number(number)}`);
      } else {
        words[name] = Number(number);
      }
    }

    const wasOn = isOn();
    let moves = true;

    for (const code of codes) {
      if (["g0", "g1", "g2", "g3"].includes(code)) {
        motion = Number(code[1]);
      } else if (code === "g20" || code === "g21") {
        unit = code === "g20" ? INCH : 1;
      } else if (code === "g90" || code === "g91") {
        relative = code === "g91";
      } else if (code === "g92") {
        place = { x: words.x === undefined ? place.x : words.x * unit, y: words.y === undefined ? place.y : words.y * unit };
        z = words.z === undefined ? z : words.z * unit;
        moves = false;
      } else if (code === "g28") {
        place = { x: 0, y: 0 };
        moves = false;
      } else if (code === "m3" || code === "m4") {
        spindle = true;
      } else if (code === "m5") {
        spindle = false;
      } else if (code === "m0" || code === "m1" || code === "m6") {
        // It waits for another pen, which has been named already if Pen wrote the file.
        if (!isPenNamed && words.t === undefined) {
          stops += 1;
          useLayer(`stop ${stops}`, `Pen ${stops + 1}`);
        }

        isPenNamed = false;
      } else if (code.startsWith("m") || ["g4", "g10", "g30", "g53"].includes(code)) {
        moves = false;
      }
    }

    if (words.t !== undefined) {
      useLayer(`tool ${words.t}`, `Tool ${words.t}`);
    }

    // On its own, S is how far a servo turns or how strong a laser is.
    if (words.s !== undefined && !codes.some((code) => code.startsWith("m") && !["m3", "m4"].includes(code))) {
      power = words.s;
    }

    if (isOn() !== wasOn) {
      steps.push({ from: place, points: [], z, on: isOn(), draws: false, layer });
    }

    if (!moves) {
      continue;
    }

    if (words.z !== undefined) {
      z = relative ? (z ?? 0) + words.z * unit : words.z * unit;
    }

    const go = (word, now) => (word === undefined ? now : relative ? now + word * unit : word * unit);
    const next = { x: go(words.x, place.x), y: go(words.y, place.y) };
    const isArc = motion > 1 && [words.i, words.j, words.r].some((word) => word !== undefined);
    const scaled = (word) => (word === undefined ? undefined : word * unit);

    if (isArc || next.x !== place.x || next.y !== place.y) {
      const points = isArc ? followArc(place, next, { i: scaled(words.i), j: scaled(words.j), r: scaled(words.r) }, motion === 2) : [next];

      steps.push({ from: place, points, z, on: isOn(), draws: motion > 0, layer });
      place = next;
    } else if (words.z !== undefined) {
      steps.push({ from: place, points: [], z, on: isOn(), draws: false, layer });
    }
  }

  return { steps, layers, paper };
}

/** How this file lowers its pen: by height, by switching something on, or only by the kind of move. */
function findDown(steps) {
  const heights = steps.filter(({ z }) => z !== null);
  const lowest = heights.reduce((least, { z }) => Math.min(least, z), Infinity);
  const higher = heights.filter(({ z }) => z > lowest);

  if (higher.length > 0) {
    // It may start far up, so the height at which it travels says more than the greatest one.
    const travels = higher.filter(({ points, draws }) => points.length > 0 && !draws);
    const least = travels.length > 0 ? travels.reduce((now, { z }) => Math.min(now, z), Infinity) : higher.reduce((now, { z }) => Math.max(now, z), -Infinity);
    const limit = (lowest + least) / 2;

    return ({ z }) => z !== null && z <= limit;
  }

  if (steps.some(({ on }) => on)) {
    // A laser can stay on between lines, but not while it goes as fast as it can.
    return ({ on, draws, points }) => on && (draws || points.length === 0);
  }

  return ({ draws }) => draws;
}

export function readGCodeLines(source) {
  const { steps, layers, paper } = followMachine(String(source ?? ""));
  const isDown = findDown(steps);
  const box = { left: Infinity, right: -Infinity, low: Infinity, high: -Infinity };
  let line = null;

  function finish(isLifted) {
    // One point is a dot if the pen went up from there, and otherwise it did nothing.
    if (line && (line.points.length > 1 || isLifted)) {
      layers.get(line.layer).lines.push(line.points);

      for (const { x, y } of line.points) {
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.low = Math.min(box.low, y);
        box.high = Math.max(box.high, y);
      }
    }

    line = null;
  }

  for (const step of steps) {
    if (!isDown(step) || (line && line.layer !== step.layer)) {
      finish(step.points.length === 0);
    }

    if (isDown(step)) {
      line ??= { layer: step.layer, points: [step.from] };

      for (const point of step.points) {
        line.points.push(point);
      }
    }
  }

  finish(false);

  const isEmpty = box.left > box.right;
  const { width, height } = paper ?? (isEmpty ? { width: 100, height: 100 } : { width: box.right - box.left + MARGIN * 2, height: box.high - box.low + MARGIN * 2 });
  const left = paper || isEmpty ? 0 : box.left - MARGIN;
  const top = paper || isEmpty ? height : box.high + MARGIN;
  const drawn = [...layers.values()].filter(({ lines }) => lines.length > 0);

  return {
    width, height, skippedWords: 0, skippedPictures: 0,
    layers: drawn.map(({ name, color, lines }) => ({
      name, color,
      lines: lines.map((points) => ({ xs: Float32Array.from(points, ({ x }) => x - left), ys: Float32Array.from(points, ({ y }) => top - y) })),
    })),
  };
}

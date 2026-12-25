/**
 * Reads any SVG as a pen plotter does: the outline of every shape, in mm, sorted by layer and by colour. It works on the text, without
 * a browser. Filled areas give their outline only, and words have to be turned into paths first.
 */

const MM_PER_UNIT = { "": 25.4 / 96, px: 25.4 / 96, pt: 25.4 / 72, pc: 25.4 / 6, in: 25.4, cm: 10, mm: 1, q: 0.25 };
/** How far a curve may be from the straight steps it is drawn in. */
const CLOSE_ENOUGH_MM = 0.015;
const DEEPEST = 40;
const MOST_SHAPES = 200000;
const IDENTITY = [1, 0, 0, 1, 0, 0];

const COLOURS = {
  black: "#000000", white: "#ffffff", red: "#ff0000", lime: "#00ff00", green: "#008000", blue: "#0000ff", yellow: "#ffff00", cyan: "#00ffff", aqua: "#00ffff",
  magenta: "#ff00ff", fuchsia: "#ff00ff", gray: "#808080", grey: "#808080", silver: "#c0c0c0", maroon: "#800000", olive: "#808000", purple: "#800080", teal: "#008080",
  navy: "#000080", orange: "#ffa500", pink: "#ffc0cb", brown: "#a52a2a", gold: "#ffd700", indigo: "#4b0082", violet: "#ee82ee", crimson: "#dc143c", coral: "#ff7f50",
  salmon: "#fa8072", tomato: "#ff6347", turquoise: "#40e0d0", darkblue: "#00008b", darkgreen: "#006400", darkred: "#8b0000", steelblue: "#4682b4", royalblue: "#4169e1",
};

/** A colour as #rrggbb, null for none, or undefined if it cannot be read. */
export function readColour(text) {
  const value = String(text ?? "").trim().toLowerCase();

  if (value === "none" || value === "transparent") {
    return null;
  }

  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(value);

  if (short) {
    return `#${short.slice(1).map((digit) => digit + digit).join("")}`;
  }

  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(value)) {
    return value.slice(0, 7);
  }

  const parts = /^rgba?\(([^)]*)\)/.exec(value)?.[1].split(/[\s,/]+/).filter(Boolean);

  if (parts?.length >= 3) {
    const channels = parts.slice(0, 3).map((part) => Math.round(Math.min(255, Math.max(0, part.endsWith("%") ? parseFloat(part) * 2.55 : parseFloat(part)))));

    return channels.every(Number.isFinite) ? `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}` : undefined;
  }

  return Object.hasOwn(COLOURS, value) ? COLOURS[value] : undefined;
}

function decodeText(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);

      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }

    return named[name] ?? whole;
  });
}

/** The elements of the file as a tree of { name, attributes, children, text }. */
function readTree(source) {
  const root = { name: "", attributes: {}, children: [], text: "" };
  const open = [root];
  const pattern = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[]|\[[\s\S]*?\])*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/gi;

  for (const [, data, closing, opening, attributeText, closesItself, words] of source.matchAll(pattern)) {
    const parent = open.at(-1);

    if (opening) {
      const attributes = {};

      for (const [, name, double, single] of attributeText.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        attributes[name] = decodeText(double ?? single ?? "");
      }

      const element = { name: opening.replace(/^svg:/, ""), attributes, children: [], text: "" };

      parent.children.push(element);

      if (!closesItself) {
        open.push(element);
      }
    } else if (closing) {
      const name = closing.replace(/^svg:/, "");
      const at = open.findLastIndex((element) => element.name === name);

      if (at > 0) {
        open.length = at;
      }
    } else if (parent !== root) {
      parent.text += data ?? decodeText(words ?? "");
    }
  }

  return root;
}

function readDeclarations(text) {
  const values = {};

  for (const part of text.split(";")) {
    const colon = part.indexOf(":");

    if (colon > 0) {
      values[part.slice(0, colon).trim().toLowerCase()] = part.slice(colon + 1).replace(/!important/i, "").trim();
    }
  }

  return values;
}

/** The rules of the style sheets in the file that name an element, a class or an id. */
function readRules(root) {
  const rules = [];

  (function look(element) {
    if (element.name === "style") {
      for (const [, selectors, body] of element.text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        for (const selector of selectors.split(",")) {
          const match = /^([\w-]+|\*)?((?:[.#][\w-]+)*)$/.exec(selector.trim());

          if (match && (match[1] || match[2])) {
            const names = match[2].match(/[.#][\w-]+/g) ?? [];

            rules.push({
              element: match[1] === "*" ? undefined : match[1], ids: names.filter((name) => name[0] === "#").map((name) => name.slice(1)),
              classes: names.filter((name) => name[0] === ".").map((name) => name.slice(1)), values: readDeclarations(body),
            });
          }
        }
      }
    }

    element.children.forEach(look);
  })(root);

  const weight = ({ ids, classes, element }) => ids.length * 100 + classes.length * 10 + (element ? 1 : 0);

  return rules.sort((one, other) => weight(one) - weight(other));
}

const INHERITED = ["stroke", "fill", "visibility", "color", "stroke-width"];

function findStyle({ name, attributes }, inherited, rules) {
  const own = {};

  for (const key of [...INHERITED, "display", "opacity"]) {
    if (attributes[key] !== undefined) {
      own[key] = attributes[key];
    }
  }

  const classes = (attributes.class ?? "").split(/\s+/);

  for (const rule of rules) {
    if ((!rule.element || rule.element === name) && rule.ids.every((id) => id === attributes.id) && rule.classes.every((one) => classes.includes(one))) {
      Object.assign(own, rule.values);
    }
  }

  Object.assign(own, readDeclarations(attributes.style ?? ""));

  const style = { ...inherited };

  for (const key of INHERITED) {
    if (own[key] !== undefined && own[key] !== "inherit") {
      style[key] = own[key];
    }
  }

  return { style, isGone: own.display === "none" };
}

const multiply = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];

function readTransform(text = "") {
  let matrix = IDENTITY;

  for (const [, kind, body] of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = (body.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const radians = ((n[0] ?? 0) * Math.PI) / 180;
    const next = {
      matrix: () => (n.length === 6 ? n : IDENTITY),
      translate: () => [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0],
      scale: () => [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0],
      rotate: () => {
        const turn = [Math.cos(radians), Math.sin(radians), -Math.sin(radians), Math.cos(radians), 0, 0];

        return n.length >= 3 ? multiply(multiply([1, 0, 0, 1, n[1], n[2]], turn), [1, 0, 0, 1, -n[1], -n[2]]) : turn;
      },
      skewX: () => [1, 0, Math.tan(radians), 1, 0, 0],
      skewY: () => [1, Math.tan(radians), 0, 1, 0, 0],
    }[kind];

    if (next) {
      matrix = multiply(matrix, next());
    }
  }

  return matrix;
}

function readLength(text, whole = 100) {
  const match = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(%|[a-z]*)/i.exec(text ?? "");

  if (!match) {
    return null;
  }

  const unit = match[2].toLowerCase();

  return { value: unit === "%" ? (Number(match[1]) / 100) * whole : Number(match[1]), unit: unit === "%" ? "" : unit, isShare: unit === "%" };
}

/** A length inside the drawing, in its own units. */
function readUnits(text, whole, otherwise = 0) {
  const length = readLength(text, whole);

  return length ? (length.value * (MM_PER_UNIT[length.unit] ?? MM_PER_UNIT[""])) / MM_PER_UNIT[""] : otherwise;
}

/** Collects the points of outlines, with curves taken apart into steps too short to see. `scale` is mm per unit. */
class Outline {
  constructor(scale) {
    this.scale = Math.max(scale, 1e-9);
    this.lines = [];
    this.line = null;
    this.x = 0;
    this.y = 0;
  }

  moveTo(x, y) {
    this.line = null;
    this.x = x;
    this.y = y;
  }

  lineTo(x, y) {
    if (!this.line) {
      this.line = [this.x, this.y];
      this.lines.push(this.line);
    }

    this.line.push(x, y);
    this.x = x;
    this.y = y;
  }

  curveTo(x1, y1, x2, y2, x, y) {
    const { x: x0, y: y0 } = this;
    // How far the curve bends away from a straight line says how many steps it takes.
    const bend = Math.max(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x, y1 - 2 * y2 + y)) * this.scale;
    const steps = Math.min(400, Math.max(1, Math.ceil(Math.sqrt((0.75 * bend) / CLOSE_ENOUGH_MM))));

    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const u = 1 - t;

      this.lineTo(u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y);
    }
  }

  arcTo(rx, ry, turned, large, sweep, x, y) {
    const { x: x0, y: y0 } = this;

    if (!rx || !ry || (x === x0 && y === y0)) {
      this.lineTo(x, y);
      return;
    }

    // From the end points to the middle, as in appendix B.2.4 of the SVG specification.
    const angle = (turned * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const halfX = (cos * (x0 - x)) / 2 + (sin * (y0 - y)) / 2;
    const halfY = (-sin * (x0 - x)) / 2 + (cos * (y0 - y)) / 2;
    const tooSmall = Math.sqrt(Math.max(1, (halfX / rx) ** 2 + (halfY / ry) ** 2));
    const a = Math.abs(rx) * tooSmall;
    const b = Math.abs(ry) * tooSmall;
    const below = (a * halfY) ** 2 + (b * halfX) ** 2;
    const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ((a * b) ** 2 - below) / below));
    const middleX = (factor * a * halfY) / b;
    const middleY = (-factor * b * halfX) / a;
    const centreX = cos * middleX - sin * middleY + (x0 + x) / 2;
    const centreY = sin * middleX + cos * middleY + (y0 + y) / 2;
    const from = Math.atan2((halfY - middleY) / b, (halfX - middleX) / a);
    let round = Math.atan2((-halfY - middleY) / b, (-halfX - middleX) / a) - from;

    if (sweep && round < 0) {
      round += Math.PI * 2;
    } else if (!sweep && round > 0) {
      round -= Math.PI * 2;
    }

    const widest = Math.max(a, b) * this.scale;
    const steps = Math.min(720, Math.max(2, Math.ceil(Math.abs(round) / (2 * Math.acos(1 - Math.min(0.5, CLOSE_ENOUGH_MM / Math.max(widest, 1e-9)))))));

    for (let step = 1; step < steps; step += 1) {
      const at = from + (round * step) / steps;

      this.lineTo(centreX + a * Math.cos(at) * cos - b * Math.sin(at) * sin, centreY + a * Math.cos(at) * sin + b * Math.sin(at) * cos);
    }

    this.lineTo(x, y);
  }

  ellipse(cx, cy, rx, ry) {
    this.moveTo(cx + rx, cy);
    this.arcTo(rx, ry, 0, false, true, cx - rx, cy);
    this.arcTo(rx, ry, 0, false, true, cx + rx, cy);
  }
}

const ARGUMENTS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** Draws the `d` of a path. As browsers do, it stops at the first thing it cannot read and keeps what came before. */
function followPath(outline, d) {
  const number = /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy;
  const flag = /[\s,]*([01])/y;
  const letter = /[\s,]*([a-z])/iy;
  let at = 0;
  let command = "";
  let startX = 0;
  let startY = 0;
  let handle = null;

  function read(pattern) {
    pattern.lastIndex = at;
    const match = pattern.exec(d);

    if (match) {
      at = pattern.lastIndex;
    }

    return match?.[1];
  }

  for (;;) {
    const next = read(letter);

    if (next !== undefined) {
      command = next;
    } else if (!command || command.toLowerCase() === "z") {
      return;
    }

    const kind = command.toLowerCase();

    if (!(kind in ARGUMENTS)) {
      return;
    }

    const n = [];

    for (let index = 0; index < ARGUMENTS[kind]; index += 1) {
      const value = read(kind === "a" && (index === 3 || index === 4) ? flag : number);

      if (value === undefined) {
        return;
      }

      n.push(Number(value));
    }

    const isRelative = command === kind;
    const { x, y } = outline;
    const toX = isRelative ? x : 0;
    const toY = isRelative ? y : 0;
    let nextHandle = null;

    if (kind === "m") {
      outline.moveTo(toX + n[0], toY + n[1]);
      startX = outline.x;
      startY = outline.y;
      // More pairs after a move are lines.
      command = isRelative ? "l" : "L";
    } else if (kind === "z") {
      if (outline.line && (x !== startX || y !== startY)) {
        outline.lineTo(startX, startY);
      }

      outline.moveTo(startX, startY);
    } else if (kind === "l") {
      outline.lineTo(toX + n[0], toY + n[1]);
    } else if (kind === "h") {
      outline.lineTo(toX + n[0], y);
    } else if (kind === "v") {
      outline.lineTo(x, toY + n[0]);
    } else if (kind === "c" || kind === "s") {
      const first = kind === "c" ? [toX + n[0], toY + n[1]] : handle?.kind === "c" ? [2 * x - handle.x, 2 * y - handle.y] : [x, y];
      const [x2, y2, endX, endY] = kind === "c" ? n.slice(2) : n;

      outline.curveTo(...first, toX + x2, toY + y2, toX + endX, toY + endY);
      nextHandle = { kind: "c", x: toX + x2, y: toY + y2 };
    } else if (kind === "q" || kind === "t") {
      const [middleX, middleY] = kind === "q" ? [toX + n[0], toY + n[1]] : handle?.kind === "q" ? [2 * x - handle.x, 2 * y - handle.y] : [x, y];
      const [endX, endY] = kind === "q" ? [toX + n[2], toY + n[3]] : [toX + n[0], toY + n[1]];

      outline.curveTo(x + ((middleX - x) * 2) / 3, y + ((middleY - y) * 2) / 3, endX + ((middleX - endX) * 2) / 3, endY + ((middleY - endY) * 2) / 3, endX, endY);
      nextHandle = { kind: "q", x: middleX, y: middleY };
    } else {
      outline.arcTo(n[0], n[1], n[2], n[3] === 1, n[4] === 1, toX + n[5], toY + n[6]);
    }

    handle = nextHandle;
  }
}

function readNumbers(text = "") {
  return (text.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
}

function drawShape(outline, { name, attributes }, view) {
  const across = (key, otherwise) => readUnits(attributes[key], view.width, otherwise);
  const down = (key, otherwise) => readUnits(attributes[key], view.height, otherwise);

  if (name === "path") {
    followPath(outline, attributes.d ?? "");
  } else if (name === "line") {
    outline.moveTo(across("x1"), down("y1"));
    outline.lineTo(across("x2"), down("y2"));
  } else if (name === "polyline" || name === "polygon") {
    const n = readNumbers(attributes.points);

    for (let index = 0; index + 1 < n.length; index += 2) {
      if (index === 0) {
        outline.moveTo(n[0], n[1]);
      } else {
        outline.lineTo(n[index], n[index + 1]);
      }
    }

    if (name === "polygon" && n.length > 5) {
      outline.lineTo(n[0], n[1]);
    }
  } else if (name === "circle") {
    const r = readUnits(attributes.r, Math.hypot(view.width, view.height) / Math.SQRT2);

    if (r > 0) {
      outline.ellipse(across("cx"), down("cy"), r, r);
    }
  } else if (name === "ellipse") {
    const rx = across("rx");
    const ry = down("ry");

    if (rx > 0 && ry > 0) {
      outline.ellipse(across("cx"), down("cy"), rx, ry);
    }
  } else if (name === "rect") {
    const [x, y, width, height] = [across("x"), down("y"), across("width"), down("height")];

    if (!(width > 0 && height > 0)) {
      return;
    }

    const askedX = across("rx", null);
    const askedY = down("ry", null);
    const rx = Math.min(width / 2, Math.max(0, askedX ?? askedY ?? 0));
    const ry = Math.min(height / 2, Math.max(0, askedY ?? askedX ?? 0));

    outline.moveTo(x + rx, y);
    outline.lineTo(x + width - rx, y);
    outline.arcTo(rx, ry, 0, false, true, x + width, y + ry);
    outline.lineTo(x + width, y + height - ry);
    outline.arcTo(rx, ry, 0, false, true, x + width - rx, y + height);
    outline.lineTo(x + rx, y + height);
    outline.arcTo(rx, ry, 0, false, true, x, y + height - ry);
    outline.lineTo(x, y + ry);
    outline.arcTo(rx, ry, 0, false, true, x + rx, y);
  }
}

const SHAPES = new Set(["path", "line", "polyline", "polygon", "circle", "ellipse", "rect"]);
/** What these hold shows only where something else uses it. */
const NOT_DRAWN = new Set(["defs", "symbol", "clipPath", "mask", "marker", "pattern", "linearGradient", "radialGradient", "metadata", "style", "script", "title", "desc", "filter"]);

/** The matrix that fits a view box into its place, as `preserveAspectRatio` asks. */
function fitView(viewBox, width, height, how = "") {
  if (!viewBox) {
    return IDENTITY;
  }

  const [x, y, viewWidth, viewHeight] = viewBox;
  let scaleX = width / viewWidth;
  let scaleY = height / viewHeight;

  if (/none/.test(how)) {
    return [scaleX, 0, 0, scaleY, -x * scaleX, -y * scaleY];
  }

  scaleX = /slice/.test(how) ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  scaleY = scaleX;

  const spareX = (width - viewWidth * scaleX) * (/xMin/.test(how) ? 0 : /xMax/.test(how) ? 1 : 0.5);
  const spareY = (height - viewHeight * scaleY) * (/YMin/.test(how) ? 0 : /YMax/.test(how) ? 1 : 0.5);

  return [scaleX, 0, 0, scaleY, spareX - x * scaleX, spareY - y * scaleY];
}

function readViewBox(text) {
  const n = readNumbers(text);

  return n.length === 4 && n[2] > 0 && n[3] > 0 ? n : null;
}

/**
 * Gives { width, height, layers: [{ name, color, lines: [{ xs, ys }] }], skippedWords, skippedPictures }. Inkscape's layers stay
 * apart, and so do the colours in one, as each is a pen. As the AxiDraw does, it leaves out layers whose names start with %.
 * `findColour` can read colours that this file has no name for.
 */
export function readSvgLines(source, { findColour = () => undefined } = {}) {
  const tree = readTree(String(source ?? ""));
  const svg = tree.children.find(({ name }) => name === "svg");

  if (!svg) {
    throw new Error("that file is not an SVG");
  }

  const viewBox = readViewBox(svg.attributes.viewBox);
  const askedWidth = readLength(svg.attributes.width);
  const askedHeight = readLength(svg.attributes.height);
  const toMm = (length) => (length && !length.isShare && length.value > 0 ? length.value * (MM_PER_UNIT[length.unit] ?? MM_PER_UNIT[""]) : null);
  const viewRatio = viewBox ? viewBox[3] / viewBox[2] : null;
  let width = toMm(askedWidth);
  let height = toMm(askedHeight);

  if (!width && !height) {
    [width, height] = viewBox ? [viewBox[2] * MM_PER_UNIT[""], viewBox[3] * MM_PER_UNIT[""]] : [300 * MM_PER_UNIT[""], 150 * MM_PER_UNIT[""]];
  } else {
    width ??= viewRatio ? height / viewRatio : height;
    height ??= viewRatio ? width * viewRatio : width;
  }

  const rules = readRules(tree);
  const byId = new Map();

  (function remember(element) {
    if (element.attributes.id && !byId.has(element.attributes.id)) {
      byId.set(element.attributes.id, element);
    }

    element.children.forEach(remember);
  })(tree);

  const layers = new Map();
  const result = { width, height, layers: [], skippedWords: 0, skippedPictures: 0 };
  let shapes = 0;

  function colourOf(style) {
    for (const paint of [style.stroke, style.fill]) {
      const value = paint === "currentColor" ? style.color ?? "black" : paint;
      const colour = readColour(value) ?? (value && readColour(value) === undefined ? readColour(findColour(value)) ?? "#000000" : null);

      if (colour) {
        return colour;
      }
    }

    return null;
  }

  function keep(outline, matrix, colour, layer) {
    const [a, b, c, d, e, f] = matrix;
    const key = `${layer.key}|${colour}`;

    for (const points of outline.lines) {
      if (!layers.has(key)) {
        layers.set(key, { name: layer.name, color: colour, lines: [], order: layer.order });
      }

      const xs = new Float32Array(points.length / 2);
      const ys = new Float32Array(points.length / 2);

      for (let index = 0; index < xs.length; index += 1) {
        xs[index] = a * points[index * 2] + c * points[index * 2 + 1] + e;
        ys[index] = b * points[index * 2] + d * points[index * 2 + 1] + f;
      }

      layers.get(key).lines.push({ xs, ys });
    }
  }

  let layerCount = 0;

  function walk(element, matrix, inherited, layer, view, depth) {
    const { name, attributes, children } = element;

    if (depth > DEEPEST || NOT_DRAWN.has(name) || name.includes(":")) {
      return;
    }

    const { style, isGone } = findStyle(element, inherited, rules);

    if (isGone) {
      return;
    }

    let here = multiply(matrix, readTransform(attributes.transform));
    let ownLayer = layer;

    if (attributes["inkscape:groupmode"] === "layer") {
      const label = (attributes["inkscape:label"] ?? attributes.id ?? "").trim();

      if (label.startsWith("%")) {
        return;
      }

      layerCount += 1;
      ownLayer = { key: `layer ${layerCount}`, name: label || `Layer ${layerCount}`, order: layerCount };
    }

    if (SHAPES.has(name)) {
      shapes += 1;

      if (shapes > MOST_SHAPES) {
        throw new Error(`that file has more than ${MOST_SHAPES.toLocaleString("en")} shapes`);
      }

      const colour = style.visibility === "hidden" || style.visibility === "collapse" ? null : colourOf(style);
      const outline = new Outline(Math.sqrt(Math.abs(here[0] * here[3] - here[1] * here[2])));

      drawShape(outline, element, view);

      // Many programs lay a filled rectangle under everything as the paper. A plotter should not draw round it.
      const isBackground = name === "rect" && !readColour(style.stroke ?? "none") && outline.lines[0]?.length && coversPaper(outline.lines[0], here, width, height);

      if (colour && !isBackground) {
        keep(outline, here, colour, ownLayer);
      }

      return;
    }

    if (name === "use") {
      const target = byId.get((attributes.href ?? attributes["xlink:href"] ?? "").replace(/^#/, ""));

      if (target) {
        const moved = multiply(here, [1, 0, 0, 1, readUnits(attributes.x, view.width), readUnits(attributes.y, view.height)]);
        const drawn = target.name === "symbol" ? { ...target, name: "svg", attributes: { width: attributes.width, height: attributes.height, ...target.attributes } } : target;

        walk(drawn, moved, style, ownLayer, view, depth + 1);
      }

      return;
    }

    if (name === "text") {
      result.skippedWords += 1;
      return;
    }

    if (name === "image" || name === "foreignObject") {
      result.skippedPictures += 1;
      return;
    }

    let inner = view;

    if (name === "svg" && depth > 0) {
      const box = readViewBox(attributes.viewBox);
      const placeWidth = readUnits(attributes.width, view.width, box?.[2] ?? view.width);
      const placeHeight = readUnits(attributes.height, view.height, box?.[3] ?? view.height);

      here = multiply(here, [1, 0, 0, 1, readUnits(attributes.x, view.width), readUnits(attributes.y, view.height)]);
      here = multiply(here, fitView(box, placeWidth, placeHeight, attributes.preserveAspectRatio));
      inner = { width: box?.[2] ?? placeWidth, height: box?.[3] ?? placeHeight };
    }

    const shown = name === "switch" ? children.slice(0, 1) : children;

    shown.forEach((child) => walk(child, here, style, ownLayer, inner, depth + 1));
  }

  const start = viewBox ? fitView(viewBox, width, height, svg.attributes.preserveAspectRatio) : [MM_PER_UNIT[""], 0, 0, MM_PER_UNIT[""], 0, 0];
  const view = viewBox ? { width: viewBox[2], height: viewBox[3] } : { width: width / MM_PER_UNIT[""], height: height / MM_PER_UNIT[""] };

  walk(svg, start, { fill: "black", stroke: "none" }, { key: "", name: "", order: 0 }, view, 0);
  result.layers = [...layers.values()].sort((one, other) => one.order - other.order).map(({ name, color, lines }) => ({ name, color, lines }));

  return result;
}

function coversPaper(points, [a, b, c, d, e, f], width, height) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;

  for (let index = 0; index < points.length; index += 2) {
    const x = a * points[index] + c * points[index + 1] + e;
    const y = b * points[index] + d * points[index + 1] + f;

    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }

  const spare = Math.max(width, height) * 0.005;

  return left <= spare && top <= spare && right >= width - spare && bottom >= height - spare;
}

/**
 * The words a sketch can use. A sketch is plain JavaScript that calls these to say what the plotter should draw. docs/sketches.md
 * describes them all.
 *
 * This function is also sent as text into the sandbox where sketches run, so it must not use anything from outside itself.
 */
export function createSketchLanguage({ seed = 1, values = {} } = {}) {
  const PAPERS = { A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], A7: [74, 105], LETTER: [215.9, 279.4], LEGAL: [215.9, 355.6], POSTCARD: [101.6, 152.4] };
  const KINDS = {
    fountain: "fountain-pen", "fountain-pen": "fountain-pen", rollerball: "rollerball", gel: "gel", "felt-tip": "felt-tip", highlighter: "highlighter", embossing: "embossing-tool", "embossing-tool": "embossing-tool",
    water: "water", smudge: "smudge", blow: "blow", pencil: "pencil", crayon: "crayon", eraser: "eraser",
    "coloured-pencil": "coloured-pencil", "colored-pencil": "coloured-pencil",
  };
  const OPTIONS = {
    color: "inkColor", colour: "inkColor", width: "nibWidth", flow: "flow", flex: "flex", stub: "stub", angle: "nibAngle", sheen: "sheen", sheenColor: "sheenColor", shimmer: "shimmer", strength: "strength", opacity: "opacity",
    glow: "fluorescence",
    feedSpeed: "feedSpeed", pressureFlow: "pressureFlow", skipping: "skipping", impression: "impression", smearing: "smearing", thickness: "tipThickness", corners: "corners", deepening: "deepening", thickColor: "thickColor", dryingTime: "dryingTime", recedingAngle: "recedingAngle", edgeDarkening: "edgeDarkening", dyeSplit: "dyeSplit",
  };
  const PENCIL_OPTIONS = { lead: "lead", width: "nibWidth", impression: "impression" };
  const COLOURED_OPTIONS = { color: "inkColor", colour: "inkColor", width: "nibWidth", impression: "impression" };
  const CRAYON_OPTIONS = { wax: "wax", color: "inkColor", colour: "inkColor", width: "nibWidth" };
  /** What a pen can have that is one of a few words. */
  const WORDS = { wax: ["artist", "school"] };
  const LEADS = ["4H", "2H", "HB", "B", "2B", "4B", "6B"];
  /** What water, smudge, blow and the eraser can have. They leave out the options of a pen, and a pen leaves out theirs. */
  const WET_OPTIONS = { radius: "wetRadius", strength: "wetStrength" };
  const HAND_OPTIONS = {
    looseness: "drawingLooseness", tremor: "tremor", pace: "pace", fluency: "drawingFluency", rounding: "cornerCutting", variation: "variation", hesitation: "hesitation",
    pressureChanges: "pressureVariation", downstrokes: "drawingDownstrokes", lift: "drawingLift", buildUp: "drawingBuildUp",
  };
  const PAPER_OPTIONS = {
    color: "paperColor", colour: "paperColor", ruling: "ruling", weight: "paperWeight", seeThrough: "seeThrough", absorbency: "absorbency", feathering: "feathering", wicking: "wicking", whiskers: "whiskers", roughness: "tooth", grain: "toothSize", pressing: "pressing", mottle: "mottle", fibreLength: "fibreLength", fibreWidth: "fibreWidth", fibreAlignment: "fibreAlignment", fibres: "fibres", strands: "strands", gloss: "gloss", softness: "softness", laid: "laid", scatter: "scatter",
  };
  const LIGHT_OPTIONS = { direction: "lightAzimuth", height: "lightElevation", size: "lightSize", room: "room", brightness: "brightness", warmth: "warmth", fill: "fill", backlight: "backlight" };
  const LOOK_WORDS = { ruling: ["none", "lines", "dots", "grid"], room: ["plain", "window", "lamp", "studio"] };
  const paper = { width: 148, height: 105 };
  const look = {};
  const pens = [];
  const hands = [];
  const lines = [];
  const sliders = [];
  const printed = [];
  const kept = [];
  const penCalls = [];
  const MOST_PEN_CALLS = 2000;
  let matrix = [1, 0, 0, 1, 0, 0];
  let penNow = -1;
  /** Which of the hands draws, or -1 for the plotter. */
  let handNow = -1;
  let speedNow = null;
  let pressureNow = 0.5;
  /** The line that lineTo adds to, and where the pen is. */
  let open = null;
  let last = null;
  let place = null;
  let state = seed >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;

    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }

  function fail(message) {
    throw new Error(message);
  }

  function number(value, what) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      fail(`${what} should be a number, not ${typeof value === "number" ? value : JSON.stringify(value) ?? typeof value}`);
    }

    return value;
  }

  function point(value, what) {
    const [x, y] = Array.isArray(value) || ArrayBuffer.isView(value) ? value : [value?.x, value?.y];

    return [number(x, `x in ${what}`), number(y, `y in ${what}`)];
  }

  const place2 = ([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];

  function begin() {
    if (penNow < 0) {
      language.pen("fountain");
    }

    last = { xs: [], ys: [], rests: [], pen: penNow, speed: speedNow, pressure: pressureNow, ...(handNow >= 0 && { hand: handNow }) };
    lines.push(last);
    return last;
  }

  function put(line, at) {
    const [x, y] = place2(at);

    line.xs.push(x);
    line.ys.push(y);
  }

  /** One line through these points, already checked. */
  function draw(points) {
    open = null;

    if (points.length === 0) {
      return;
    }

    const line = begin();

    points.forEach((at) => put(line, at));
    place = points[points.length - 1];
  }

  /** Chance starts over from this number, for noise too. */
  function setSeed(value = seed) {
    seed = number(value, "the seed");
    state = seed >>> 0;
    noiseValues = null;
    return seed;
  }

  // Sketches could once use seed as a number, and those still work.
  setSeed.valueOf = () => seed;
  setSeed.toString = () => String(seed);
  setSeed.toJSON = () => seed;

  /** How many steps a round shape needs, so that none of them can be seen. */
  function countSteps(radius, share) {
    const size = Math.max(Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3])) * Math.abs(radius);

    return Math.max(8, Math.min(1500, Math.ceil(share * Math.PI * Math.sqrt(size / 0.012))));
  }

  function round(x, y, rx, ry, from, to) {
    const count = countSteps(Math.max(Math.abs(rx), Math.abs(ry)), Math.abs(to - from) / (Math.PI * 2));

    return Array.from({ length: count + 1 }, (_, index) => {
      const angle = from + ((to - from) * index) / count;

      return [x + Math.cos(angle) * rx, y + Math.sin(angle) * ry];
    });
  }

  const radians = (degrees) => (degrees * Math.PI) / 180;

  let noiseValues = null;

  function noise(x, y = 0) {
    number(x, "x in noise");
    number(y, "y in noise");

    if (!noiseValues) {
      // Its own numbers, so that asking for noise does not change what random gives next.
      const before = state;

      state = (seed ^ 0x5bd1e995) >>> 0;
      noiseValues = Float32Array.from({ length: 4096 }, () => next() * 2 - 1);
      state = before;
    }

    const at = (column, row) => noiseValues[(Math.imul(column, 73) + Math.imul(row, 1621) + Math.imul(column * row, 7)) & 4095];
    const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const column = Math.floor(x);
    const row = Math.floor(y);
    const across = ease(x - column);
    const down = ease(y - row);
    const top = at(column, row) + (at(column + 1, row) - at(column, row)) * across;
    const bottom = at(column, row + 1) + (at(column + 1, row + 1) - at(column, row + 1)) * across;

    return top + (bottom - top) * down;
  }

  /** A smooth curve through points, as points close together. */
  function smooth(points, closed = false) {
    const given = Array.from(points, (at) => point(at, "smooth")).filter(([x, y], index, all) => index === 0 || x !== all[index - 1][0] || y !== all[index - 1][1]);

    if (closed && given.length > 2 && given[0][0] === given[given.length - 1][0] && given[0][1] === given[given.length - 1][1]) {
      given.pop();
    }

    const count = given.length;

    if (count < 3) {
      return given;
    }

    const at = (index) => (closed ? given[(index + count) % count] : given[index] ?? (index < 0 ? [2 * given[0][0] - given[1][0], 2 * given[0][1] - given[1][1]] : [2 * given[count - 1][0] - given[count - 2][0], 2 * given[count - 1][1] - given[count - 2][1]]));
    const result = [given[0]];

    for (let index = 0; index < (closed ? count : count - 1); index += 1) {
      const [a, b, c, d] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
      // Centripetal spacing, which never makes loops of its own.
      const gaps = [[a, b], [b, c], [c, d]].map(([one, other]) => Math.max(1e-4, Math.sqrt(Math.hypot(other[0] - one[0], other[1] - one[1]))));
      const leave = [0, 1].map((axis) => gaps[1] * ((b[axis] - a[axis]) / gaps[0] - (c[axis] - a[axis]) / (gaps[0] + gaps[1]) + (c[axis] - b[axis]) / gaps[1]));
      const arrive = [0, 1].map((axis) => gaps[1] * ((c[axis] - b[axis]) / gaps[1] - (d[axis] - b[axis]) / (gaps[1] + gaps[2]) + (d[axis] - c[axis]) / gaps[2]));
      const steps = Math.min(200, Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.25)));

      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const t2 = t * t;
        const t3 = t2 * t;

        result.push([0, 1].map((axis) => (2 * t3 - 3 * t2 + 1) * b[axis] + (t3 - 2 * t2 + t) * leave[axis] + (3 * t2 - 2 * t3) * c[axis] + (t3 - t2) * arrive[axis]));
      }
    }

    return result;
  }

  const shapes = {
    moveTo(x, y) {
      open = null;
      last = null;
      place = [number(x, "x in moveTo"), number(y, "y in moveTo")];
    },
    lineTo(x, y) {
      const to = [number(x, "x in lineTo"), number(y, "y in lineTo")];

      if (!place) {
        fail("lineTo needs a moveTo before it, to say where the line starts");
      }

      if (!open) {
        open = begin();
        put(open, place);
      }

      put(open, to);
      place = to;
    },
    /** line(x1, y1, x2, y2), or line(t => [x, y], from, to) for a curve that a function gives. */
    line(first, second, third, fourth) {
      if (typeof first === "function") {
        const from = second ?? 0;
        const to = third ?? 1;
        const count = Math.min(20000, Math.max(2, Math.round(fourth ?? 400)));

        draw(Array.from({ length: count + 1 }, (_, index) => point(first(from + ((to - from) * index) / count), "line")));
      } else {
        draw([[number(first, "x1 in line"), number(second, "y1 in line")], [number(third, "x2 in line"), number(fourth, "y2 in line")]]);
      }
    },
    polyline(points) {
      draw(Array.from(points, (at) => point(at, "polyline")));
    },
    polygon(points) {
      const all = Array.from(points, (at) => point(at, "polygon"));

      draw(all.length > 2 ? [...all, all[0]] : all);
    },
    curve(points, closed = false) {
      draw(smooth(points, closed));
    },
    rect(x, y, width, height) {
      [x, y, width, height].forEach((value) => number(value, "a size in rect"));
      draw([[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]]);
    },
    circle(x, y, radius) {
      [x, y, radius].forEach((value) => number(value, "a size in circle"));
      draw(round(x, y, radius, radius, 0, Math.PI * 2));
    },
    ellipse(x, y, rx, ry) {
      [x, y, rx, ry].forEach((value) => number(value, "a size in ellipse"));
      draw(round(x, y, rx, ry, 0, Math.PI * 2));
    },
    arc(x, y, radius, from, to) {
      [x, y, radius, from, to].forEach((value) => number(value, "a value in arc"));
      draw(round(x, y, radius, radius, radians(from), radians(to)));
    },
    dot(x, y) {
      draw([[number(x, "x in dot"), number(y, "y in dot")]]);
    },
  };

  /** Turns a function into one that takes up this pen first. */
  function withPen(index) {
    return Object.fromEntries(Object.entries(shapes).map(([name, act]) => [name, (...given) => {
      if (penNow !== index) {
        penNow = index;
        open = null;
      }

      return act(...given);
    }]));
  }

  /** Remembers what a sketch says about its paper or light. */
  function takeLook(options, known, what) {
    for (const [name, value] of Object.entries(options)) {
      const key = known[name] ?? fail(`${what} has no "${name}". It can have ${Object.keys(known).filter((option) => option !== "colour").join(", ")}`);

      if (LOOK_WORDS[key] && !LOOK_WORDS[key].includes(value)) {
        fail(`${name} of ${what} should be ${LOOK_WORDS[key].map((word) => `"${word}"`).join(", ")}, not "${value}"`);
      }

      look[key] = LOOK_WORDS[key] || key.endsWith("Color") ? String(value) : number(value, `${name} of ${what}`);
    }
  }

  const language = {
    /** Chooses the paper by name, on its side unless "portrait" follows, or by its size in mm. What it is like may come last. */
    paper(...given) {
      const isLook = (value) => value !== null && typeof value === "object";
      const [first, second] = given.filter((value) => !isLook(value));

      if (lines.length > 0) {
        fail("choose the paper before drawing on it");
      }

      if (typeof first === "string") {
        const size = PAPERS[first.toUpperCase()] ?? fail(`there is no paper called "${first}". Use A3, A4, A5, A6, A7, Letter, Legal, Postcard, or a width and a height in mm`);

        [paper.width, paper.height] = second === "portrait" ? size : [size[1], size[0]];
      } else if (first !== undefined || !given.some(isLook)) {
        paper.width = Math.min(2000, Math.max(5, number(first, "the width of the paper")));
        paper.height = Math.min(2000, Math.max(5, number(second, "the height of the paper")));
      }

      given.filter(isLook).forEach((options) => takeLook(options, PAPER_OPTIONS, "the paper"));
    },
    /** The light on the sheet, for all of the drawing. */
    light(options = {}) {
      takeLook(options, LIGHT_OPTIONS, "the light");
    },
    pen(kind = "fountain", options = {}) {
      const pen = { pen: KINDS[String(kind).toLowerCase()] ?? fail(`there is no pen called "${kind}". Use fountain, rollerball, gel, felt-tip, highlighter, embossing, pencil, coloured-pencil, crayon, eraser, water, smudge or blow`) };
      const own = ["water", "smudge", "blow", "eraser"].includes(pen.pen) ? WET_OPTIONS : { pencil: PENCIL_OPTIONS, "coloured-pencil": COLOURED_OPTIONS, crayon: CRAYON_OPTIONS }[pen.pen] ?? OPTIONS;

      for (const [name, value] of Object.entries(options)) {
        const key = own[name];

        if (!key) {
          if (OPTIONS[name] || PENCIL_OPTIONS[name] || CRAYON_OPTIONS[name] || WET_OPTIONS[name]) {
            continue;
          }

          fail(`${own === OPTIONS ? "a pen" : kind} has no "${name}". It can have ${Object.keys(own).filter((option) => option !== "colour").join(", ")}`);
        }

        if (key === "lead") {
          pen.lead = LEADS.find((lead) => lead === String(value).toUpperCase()) ?? fail(`there is no pencil lead "${value}". Use ${LEADS.join(", ")}`);
          continue;
        }

        if (WORDS[key]) {
          pen[key] = WORDS[key].find((word) => word === String(value).toLowerCase()) ?? fail(`${name} is ${WORDS[key].map((word) => `"${word}"`).join(" or ")}, not "${value}"`);
          continue;
        }

        pen[key] = key.endsWith("Color") ? String(value) : number(value, `${name} of the pen`);
      }

      const same = pens.findIndex((other) => JSON.stringify(other) === JSON.stringify(pen));

      penNow = same >= 0 ? same : pens.push(pen) - 1;

      // For the editor, which shows the pen where it is taken up.
      if (penCalls.length < MOST_PEN_CALLS) {
        penCalls.push({ pen: penNow, stack: String(new Error().stack) });
      }

      open = null;
      return withPen(penNow);
    },
    /** The lines that follow are drawn as by hand, and after hand(false) by the plotter again. */
    hand(options = {}) {
      open = null;

      if (options === false) {
        handNow = -1;
        return;
      }

      if (options === null || typeof options !== "object") {
        fail("hand takes options such as { looseness: 0.5 }, or false for the plotter");
      }

      const own = { seed };

      for (const [name, value] of Object.entries(options)) {
        const key = HAND_OPTIONS[name] ?? fail(`a hand has no "${name}". It can have ${Object.keys(HAND_OPTIONS).join(", ")}`);

        own[key] = number(value, `${name} of the hand`);
      }

      const same = hands.findIndex((other) => JSON.stringify(other) === JSON.stringify(own));

      handNow = same >= 0 ? same : hands.push(own) - 1;
    },
    speed(value) {
      speedNow = Math.min(500, Math.max(1, number(value, "speed")));
      open = null;
    },
    pressure(value) {
      pressureNow = Math.min(1, Math.max(0.05, number(value, "pressure")));
      open = null;
    },
    /** Rests with the pen on the paper, at the end of the line just drawn or where moveTo went. */
    wait(seconds) {
      number(seconds, "the time in wait");

      if (!last) {
        if (!place) {
          fail("wait needs a line or a moveTo before it, to say where the pen rests");
        }

        open = begin();
        put(open, place);
      }

      last.rests.push({ index: last.xs.length - 1, seconds });
    },
    push() {
      kept.push(matrix);
    },
    pop() {
      matrix = kept.pop() ?? fail("pop needs a push before it");
      open = null;
    },
    translate(x, y = 0) {
      turnBy([1, 0, 0, 1, number(x, "x in translate"), number(y, "y in translate")]);
    },
    rotate(degrees) {
      const angle = radians(number(degrees, "the angle in rotate"));

      turnBy([Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]);
    },
    scale(x, y = x) {
      turnBy([number(x, "x in scale"), 0, 0, number(y, "y in scale"), 0, 0]);
    },
    /** random(), random(most), random(least, most) or random(list). */
    random(first, second) {
      if (first !== null && typeof first === "object") {
        return first[Math.floor(next() * first.length)];
      }

      const [low, high] = second === undefined ? [0, first ?? 1] : [first, second];

      return number(low, "a limit of random") + (number(high, "a limit of random") - low) * next();
    },
    /** Bell-shaped around 0, with a standard deviation of 1. */
    gaussian() {
      let total = 0;

      for (let index = 0; index < 12; index += 1) {
        total += next();
      }

      return Math.max(-3.5, Math.min(3.5, total - 6));
    },
    noise,
    smooth,
    /** Remembers points, and quickly finds those near a place. */
    nearby(reach) {
      number(reach, "the reach of nearby");

      const squares = new Map();
      const isPair = (item) => Array.isArray(item) || ArrayBuffer.isView(item);
      const xOf = (item) => (isPair(item) ? item[0] : item.x);
      const yOf = (item) => (isPair(item) ? item[1] : item.y);
      const key = (x, y) => Math.floor(x / reach) * 65536 + Math.floor(y / reach);
      const near = (x, y) => {
        const found = [];

        for (let column = -1; column <= 1; column += 1) {
          for (let row = -1; row <= 1; row += 1) {
            const square = squares.get(key(x + column * reach, y + row * reach));

            for (let index = 0; square && index < square.length; index += 1) {
              const dx = xOf(square[index]) - x;
              const dy = yOf(square[index]) - y;

              if (dx * dx + dy * dy <= reach * reach) {
                found.push(square[index]);
              }
            }
          }
        }

        return found;
      };

      return {
        add(item) {
          const at = key(...point(item, "nearby"));

          if (!squares.has(at)) {
            squares.set(at, []);
          }

          squares.get(at).push(item);
          return item;
        },
        near,
        isFree: (x, y, distance = reach) => near(x, y).every((item) => (xOf(item) - x) ** 2 + (yOf(item) - y) ** 2 >= distance * distance),
      };
    },
    /** A number that a slider beside the sketch sets. */
    slider(name, usual, least = 0, most = usual * 2 || 1, step = (most - least) / 100) {
      [usual, least, most, step].forEach((value) => number(value, `a number of the slider "${name}"`));

      const asked = values[name];
      const value = typeof asked === "number" && asked >= least && asked <= most ? asked : usual;

      if (!sliders.some((slider) => slider.name === String(name))) {
        sliders.push({ name: String(name), value, usual, least, most, step });
      }

      return value;
    },
    print(...given) {
      if (printed.length < 100) {
        printed.push(given.map((value) => (typeof value === "string" ? value : JSON.stringify(value) ?? String(value))).join(" ").slice(0, 500));
      }
    },
    seed: setSeed,
    ...shapes,
  };

  /**
   * Lets Turtletoy's turtles draw with the pens of the sketch. `library` is the turtletoy package. Its square, from -100 to 100, goes
   * in the middle of the paper, as large as fits, and as there nothing is drawn outside it.
   */
  function useTurtletoy(library) {
    const clip = (x1, y1, x2, y2) => {
      let from = 0;
      let to = 1;

      for (const [start, change] of [[x1, x2 - x1], [y1, y2 - y1]]) {
        if (change === 0) {
          if (Math.abs(start) > 100) return null;
        } else {
          const ends = [(-100 - start) / change, (100 - start) / change];

          from = Math.max(from, Math.min(...ends));
          to = Math.min(to, Math.max(...ends));
        }
      }

      const at = (share) => (share === 0 ? [x1, y1] : share === 1 ? [x2, y2] : [x1 + (x2 - x1) * share, y1 + (y2 - y1) * share]);

      return from <= to ? [at(from), at(to)] : null;
    };
    const onDrawLine = (...ends) => {
      const inside = ends.every(Number.isFinite) && clip(...ends);

      if (!inside) {
        return;
      }

      const size = Math.min(paper.width, paper.height) / 200;
      const [from, to] = inside.map(([x, y]) => [paper.width / 2 + x * size, paper.height / 2 + y * size]);
      const goesOn = open !== null && place[0] === from[0] && place[1] === from[1];

      if (goesOn && from[0] === to[0] && from[1] === to[1]) {
        return;
      }

      if (!goesOn) {
        shapes.moveTo(...from);
      }

      shapes.lineTo(...to);
    };
    const turtleDraw = (code) => library.turtleDraw(code, {
      onDrawLine,
      onStepError(error) {
        throw error;
      },
    });
    const { Canvas, Turtle } = library;

    // Turtles that are made outside turtleDraw, as on the website, need something to draw on too.
    turtleDraw(() => {});
    // Turtletoy has no chance of its own, and with this one the seed counts.
    Object.assign(language, { Canvas, Turtle, turtleDraw, turtletoy: { Canvas, Turtle, turtleDraw }, Math: Object.create(Math, { random: { value: next } }) });
  }

  function turnBy([a, b, c, d, e, f]) {
    const [g, h, i, j, k, l] = matrix;

    matrix = [g * a + i * b, h * a + j * b, g * c + i * d, h * c + j * d, g * e + i * f + k, h * e + j * f + l];
    open = null;
    last = null;
    place = null;
  }

  Object.defineProperties(language, {
    width: { get: () => paper.width, enumerable: true, configurable: true },
    height: { get: () => paper.height, enumerable: true, configurable: true },
  });

  return { language, useTurtletoy, finish: () => ({ ...paper, look, pens, hands, lines, sliders, printed, penCalls }) };
}

/** The sketch as the body of a function that sees the words above. The sketch itself starts on a line of its own. */
export const BEFORE_SKETCH = "with (language) { (function () { \"use strict\";\n";
export const AFTER_SKETCH = "\n}).call(undefined); }";
/** On the website a turtle takes its steps in a function called walk. */
export const WALK = "\nif (typeof walk === \"function\") turtleDraw(() => walk);";

/**
 * Runs a sketch right here, without a sandbox and without a time limit. Only for the sketches that come with Pen: use SketchRunner
 * for anything a person wrote.
 */
export function runTrustedSketch(code, options) {
  const { language, finish } = createSketchLanguage(options);

  new Function("language", `${BEFORE_SKETCH}${code}${AFTER_SKETCH}`)(language);

  return finish();
}

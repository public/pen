import test from "node:test";
import assert from "node:assert/strict";

import { LearnedHandwriting } from "../src/hand/learned-hands.js";
import { layOutHandwriting } from "../src/hand/handwriting.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { TextPlacer, findBox, outlinePaths } from "../src/playground/text-placer.js";

const page = { width: 200, height: 100 };

function createPlacer({ ready = true, overWebPage = false } = {}) {
  const written = [];
  let plans = 0;
  const attributes = {};
  const drawn = { setAttribute: (name, value) => (attributes[name] = value) };
  const group = { querySelectorAll: () => [drawn], setAttribute: (name, value) => (attributes[name] = value), removeAttribute: (name) => delete attributes[name] };
  const playground = {
    overWebPage,
    seed: 1,
    shownView: { x: 0, y: 0, zoom: 1 },
    findOpenArea: () => ({ left: 0, right: 200, top: 100, bottom: 0 }),
    settings: { ...DEFAULT_SETTINGS, text: "hi" },
    planText() {
      plans += 1;

      return { paths: layOutHandwriting("hi", DEFAULT_SETTINGS, page, 1), ready };
    },
    writeOnPage: (text, place) => written.push({ text, place }),
  };
  const placer = new TextPlacer(playground, group);

  placer.enabled = true;

  return { placer, playground, written, attributes, countPlans: () => plans };
}

const bounds = { left: 0, top: 0, width: 800, height: 400 };
const at = (clientX, clientY) => ({ clientX, clientY });

test("the preview is the path of the pen around its own middle", () => {
  const paths = [{ xs: [10, 20], ys: [0, 5] }, { xs: [30], ys: [10] }];
  const box = findBox(paths);

  assert.deepEqual(box, { left: 10, right: 30, bottom: 0, top: 10 });
  assert.equal(outlinePaths(paths, box, 2), "M-20.0,10.0L0.0,0.0M20.0,-10.0");
  assert.equal(findBox([]), null);
});

test("the words follow the pointer without being planned again", () => {
  const { placer, attributes, countPlans } = createPlacer();

  placer.update(bounds, 4);
  assert.equal(attributes.display, "none", "nothing shows before the pointer is over the paper");

  placer.follow({ x: 10, y: 5 }, at(440, 180));
  placer.update(bounds, 4);
  assert.equal(attributes.display, undefined);
  assert.equal(attributes.transform, "translate(440.0 180.0)");

  placer.follow({ x: 20, y: 5 }, at(480, 180));
  placer.update(bounds, 4);
  assert.equal(attributes.transform, "translate(480.0 180.0)");
  assert.equal(countPlans(), 1);

  placer.forget();
  placer.update(bounds, 4);
  assert.equal(countPlans(), 2, "a change to the hand plans them again");
});

test("a click writes the words there, and the next preview waits until the pointer has moved on", () => {
  const { placer, written } = createPlacer();

  placer.follow({ x: 10, y: 5 }, at(440, 180));
  placer.write(at(440, 180));
  assert.deepEqual(written, [{ text: "hi", place: { x: 10, y: 5 } }]);
  assert.equal(placer.isShown, false);

  placer.follow({ x: 11, y: 5 }, at(444, 180));
  assert.equal(placer.isShown, false);
  placer.follow({ x: 20, y: 5 }, at(480, 180));
  assert.equal(placer.isShown, true);
});

test("words that wait for the pen stay outlined where they were placed, until it starts on them", () => {
  const { playground } = createPlacer();
  const outline = {};
  const placer = new TextPlacer(playground, null, { setAttribute: (name, value) => (outline[name] = value) });
  const entry = { text: "hi", seed: 1, place: { x: 10, y: 5 }, performance: {}, paths: [{ xs: [10, 20], ys: [5, 0] }] };

  playground.waitingWriting = [entry];
  placer.showWaiting(bounds, 4);
  assert.equal(outline.d, "M440.0,180.0L480.0,200.0");

  playground.shownView = { x: 10, y: 5, zoom: 1 };
  placer.showWaiting(bounds, 4);
  assert.equal(outline.d, "M400.0,200.0L440.0,220.0", "they move with the paper");

  entry.started = true;
  placer.showWaiting(bounds, 4);
  assert.equal(outline.d, "");
});

test("built-in letters stand in for a hand that is not ready, and a web page keeps its own place to write", () => {
  const { placer, attributes } = createPlacer({ ready: false });

  placer.follow({ x: 0, y: 0 }, at(400, 200));
  placer.update(bounds, 4);
  assert.match(attributes.d, /^M[-\d.,]+L/);
  assert.equal(attributes["data-stands-in"], true);
  assert.equal(createPlacer({ overWebPage: true }).placer.isActive, false);

  const { playground } = createPlacer();
  const outline = {};

  playground.guessPaths = () => [{ xs: [100, 110], ys: [50, 40] }];
  playground.waitingWriting = [{ text: "hi", seed: 1, place: { x: 10, y: 5 }, performance: null }];
  new TextPlacer(playground, null, { setAttribute: (name, value) => (outline[name] = value) }).showWaiting(bounds, 4);
  assert.equal(outline.d, "M420.0,160.0L460.0,200.0", "around the place where they were put");
});

test("words the model wrote before are there again at once", () => {
  const asked = [];
  let worker = null;
  const { Worker } = globalThis;

  globalThis.Worker = class {
    constructor() {
      worker = this;
    }

    postMessage(message) {
      asked.push(message);
    }
  };

  try {
    let answers = 0;
    const hands = new LearnedHandwriting(() => { answers += 1; });
    const answer = (extra) => worker.onmessage({ data: { id: asked.at(-1).id, words: [], ...extra } });

    assert.equal(hands.find("hi", "sam"), null);
    answer();
    assert.ok(hands.find("hi", "sam"));
    assert.equal(hands.find("hi", "6djta"), null);
    assert.equal(hands.has("hi", "sam"), true);
    assert.ok(hands.find("hi", "sam"), "even while the model writes something else");
    assert.equal(hands.find("hi", "6djta"), null);
    assert.equal(asked.length, 2, "and that is not asked for again");
    answer({ problem: "no model" });
    assert.ok(hands.find("hi", "6djta"), "our own letters are used after a problem");
    assert.equal(hands.has("hi", "6djta"), false, "but not kept");
    assert.equal(answers, 2);
  } finally {
    globalThis.Worker = Worker;
  }
});

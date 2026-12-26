import test from "node:test";
import assert from "node:assert/strict";

import { SheetRecovery, drawingFromSheet, flattenPoints, isAskedFor, sortSheets, spreadPoints } from "../src/playground/sheet-recovery.js";
import { AutomaticQuality } from "../src/playground/frame-timer.js";
import { SheetRecording } from "../src/simulation/sheet-recording.js";

/** The browser's storage, as far as a sheet needs it. */
class FakeStore {
  constructor() {
    this.sheets = new Map();
    this.parts = new Map();
    this.saves = [];
  }

  async list() {
    return structuredClone([...this.sheets.values()]);
  }

  async save(sheet, parts = {}) {
    const { id } = sheet, { basis, events } = structuredClone(parts), kept = this.parts.get(id) ?? { basis: null, events: [] };

    this.saves.push(parts);
    this.sheets.set(id, structuredClone(sheet));
    this.parts.set(id, { basis: basis === undefined ? kept.basis : basis, events: events ? [...kept.events.slice(0, events.at), ...events.list] : kept.events });
  }

  async readParts(id) {
    return structuredClone(this.parts.get(id) ?? { basis: null, events: [] });
  }

  async remove(id) {
    this.sheets.delete(id);
    this.parts.delete(id);
  }
}

class FakeLocks {
  constructor() {
    this.held = new Set();
  }

  async request(name, options, act) {
    this.held.add(name);

    return act();
  }

  async query() {
    return { held: [...this.held].map((name) => ({ name })) };
  }
}

function fakeTab() {
  const values = new Map();

  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

function fakePage() {
  const recording = new SheetRecording();

  return {
    recording,
    ready: Promise.resolve(),
    blank: true,
    edits: 0,
    basis: null,
    drawnLines: [],
    settings: { pen: "gel" },
    sheetContent: { content: "freehand" },
    broughtBack: null,
    describeForRecovery() {
      return { settings: { pen: "fountain-pen", paperColor: "#ffffff" }, drawnLines: this.drawnLines, sheetContent: this.sheetContent };
    },
    markRecording: () => recording.mark(),
    async bringBackSheet(drawing) {
      this.broughtBack = drawing;
      this.blank = false;
    },
    startNewSheet() {
      this.blank = true;
    },
  };
}

function fakeFile() {
  return {
    id: undefined,
    name: "Untitled",
    isChanged: true,
    onChange() {},
    start({ id, name = "Untitled" } = {}) {
      Object.assign(this, { id, name });
    },
  };
}

/** A page with everything around it. What it keeps ends up in `kept`. */
function openPage(store, tab = fakeTab()) {
  const page = fakePage(), file = fakeFile(), kept = [];
  const recovery = new SheetRecovery(page, {
    file,
    store,
    keep: async (drawing, name) => kept.push({ drawing, name }),
    openKept: async (id) => (page.opened = id),
  });

  return { page, file, kept, recovery, tab, begin: (asked = { content: "freehand" }) => recovery.begin(asked, { locks: new FakeLocks(), tab }) };
}

function drawLine({ page, recovery }, x) {
  page.blank = false;
  page.edits += 1;
  page.drawnLines.push({ points: [{ x, y: 0 }, { x, y: 5 }], tool: null });
  page.recording.addTouch(x, 0, { across: 1, along: 1, angle: 0 }, 0.01, 0.5);
  page.recording.step(1 / 60, {}, {});
  recovery.update();
}

test("a sheet comes back in the same tab after a reload, with the settings of now", async () => {
  const store = new FakeStore(), first = openPage(store);

  assert.equal(await first.begin(), false, "there is nothing yet");
  drawLine(first, 1);
  drawLine(first, 2);

  const again = openPage(store, first.tab);

  assert.equal(await again.begin(), true);
  assert.deepEqual(again.page.broughtBack.drawnLines.map(({ points }) => points[0].x), [1, 2]);
  assert.deepEqual(again.page.broughtBack.settings, { pen: "gel", paperColor: "#ffffff" });
  assert.equal(again.page.broughtBack.recording.complete, true);
  assert.deepEqual(again.page.broughtBack.recording.events, first.page.recording.events);
  assert.equal(again.file.keptEdits, -1, "it still has changes that were never kept");
});

test("each line adds only its own strokes to what is stored, and undo starts over", async () => {
  const store = new FakeStore(), opened = openPage(store);

  await opened.begin();
  drawLine(opened, 1);

  const mark = opened.page.recording.mark();

  drawLine(opened, 2);
  assert.deepEqual(store.saves.map(({ events }) => [events.at, events.list.length]), [[0, 2], [2, 2]]);

  const saves = store.saves.length;

  opened.recovery.update();
  assert.equal(store.saves.length, saves, "nothing is stored while nothing changes");

  opened.page.recording.resume(mark);
  drawLine(opened, 3);
  assert.equal(store.saves.at(-1).events.at, 0);
  assert.deepEqual((await store.readParts(opened.recovery.id)).events, opened.page.recording.events);
});

test("nothing is stored while the pen is down, unless the page is about to go", async () => {
  const store = new FakeStore(), opened = openPage(store);

  await opened.begin();
  opened.page.freehand = { down: true };
  drawLine(opened, 1);
  assert.equal(store.saves.length, 0);
  opened.recovery.update({ now: true });
  assert.equal(store.saves.length, 1);
});

test("a new sheet is not brought back, and one that was kept is opened from the drawings", async () => {
  const store = new FakeStore(), opened = openPage(store);

  await opened.begin();
  drawLine(opened, 1);
  Object.assign(opened.file, { id: 12, name: "Boat", isChanged: false });
  opened.recovery.update();

  const again = openPage(store, opened.tab);

  assert.equal(await again.begin(), true);
  assert.equal(again.page.opened, 12);
  assert.equal(again.file.name, "Boat");

  opened.page.blank = true;
  opened.recovery.update();
  assert.equal(store.sheets.size, 0);
});

test("a sheet that cannot go back on the paper goes to the drawings", async () => {
  const store = new FakeStore(), opened = openPage(store);

  await opened.begin();
  drawLine(opened, 1);

  const linked = openPage(store, opened.tab);

  assert.equal(await linked.begin({ content: "sketch", sketch: "sprig" }), false);
  assert.equal(linked.kept.length, 1);
  assert.equal(linked.kept[0].drawing.recording.events.length, 2);
  assert.equal(store.sheets.size, 0);
});

test("a sheet that keeps failing to come back stops being tried", async () => {
  const store = new FakeStore(), opened = openPage(store);

  await opened.begin();
  drawLine(opened, 1);
  store.sheets.get(opened.recovery.id).attempts = 2;

  const again = openPage(store, opened.tab);

  assert.equal(await again.begin(), false);
  assert.equal(again.page.broughtBack, null);
  assert.equal(again.kept.length, 1);
});

test("a new tab leaves alone the sheets of open tabs, and takes over the last one of those that are not", () => {
  const sheet = (id, savedAt, changed = true) => ({ id, savedAt, attempts: 0, file: { changed }, state: { sheetContent: { content: "freehand" } } });
  const sheets = [sheet("open", 9), sheet("older", 1), sheet("last", 5), sheet("kept", 7, false)];
  const { returns, keeps, drops } = sortSheets(sheets, { own: "new", open: new Set(["open", "new"]), asked: { content: "freehand" } });

  assert.equal(returns.id, "last");
  assert.deepEqual(keeps.map(({ id }) => id), ["older"]);
  assert.deepEqual(drops.map(({ id }) => id), ["kept"]);
});

test("a link brings a sheet back only if it is for what is on it", () => {
  const state = { sheetContent: { content: "sketch", sketch: "sprig" } };

  assert.equal(isAskedFor({ content: "freehand" }, state), true);
  assert.equal(isAskedFor({ content: "sketch", sketch: "sprig" }, state), true);
  assert.equal(isAskedFor({ content: "sketch", sketch: "fern" }, state), false);
  assert.equal(isAskedFor({ content: "text", text: "sprig" }, state), false);
});

test("a stored sheet turns into a drawing, with its points as they were", () => {
  const points = [{ x: 1.25, y: -2 }, { x: 3, y: 4.5 }];

  assert.deepEqual(spreadPoints(flattenPoints(points)), points);

  const state = { seed: 3, drawnLines: [{ points: flattenPoints(points), tool: { pen: "gel" } }] };
  const drawing = drawingFromSheet({ state, recording: null }, { basis: null, events: [{ kind: "step" }] });

  assert.deepEqual(drawing.drawnLines, [{ points, tool: { pen: "gel" } }]);
  assert.equal(drawing.recording, null, "without a whole recording the drawing is planned again");
});

test("ink that comes back starts at the quality it had, and the next clean sheet measures again", () => {
  const quality = new AutomaticQuality();

  quality.startAt("high");
  assert.deepEqual([quality.level, quality.isProbing, quality.interrupted], ["high", false, true]);
});

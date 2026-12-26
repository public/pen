import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { EXAMPLE_GROUPS } from "../src/hand/examples.js";
import { PEN_PRESETS } from "../src/presets/pen-presets.js";
import { DrawingFile } from "../src/playground/saved-drawings.js";
import { DEFAULT_SETTINGS } from "../src/playground/settings.js";
import { readLink } from "../src/playground/settings-link.js";
import { flipBoth, loadPanels, savePanels } from "../src/playground/side-panels.js";
import { TOOLS, ToolMemory, findRailId, findToolById, listFamily, toolIdOf } from "../src/playground/tools.js";
import { findOwnFootprint } from "../src/playground/tip-outline.js";
import { WRITING_PAD, describeBending, findDip } from "../src/simulation/bent-sheet.js";
import { describeCrushing, findSqueeze } from "../src/simulation/crushed-fibres.js";
import { countHops, findBlownDistance } from "../src/simulation/moved-ink.js";
import { PENS, leavesLine } from "../src/simulation/pens.js";
import { findShade } from "../src/playground/sticky-note.js";
import { DEFAULT_PARAMETERS } from "../src/presets/default-parameters.js";

/* The page is laid out as a drawing app: a bar, the paper, and two sidebars that slide over it. These read the page, its
   stylesheet and the panel's builder, and run what needs no browser. */

const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
const styles = await readFile(new URL("../style.css", import.meta.url), "utf8");
const panel = await readFile(new URL("../src/playground/control-panel.js", import.meta.url), "utf8");

function between(start, end) {
  const from = page.indexOf(start);

  assert.notEqual(from, -1, `${start} is in index.html`);

  const to = page.indexOf(end, from);

  assert.notEqual(to, -1, `${end} follows it`);

  return page.slice(from, to);
}

function createStorage() {
  const kept = new Map();

  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
}

test("the bar holds only what concerns the whole drawing", () => {
  const bar = between('<header class="topbar">', "</header>");
  const menus = between('<div id="drawing-menu"', '<div class="workspace">');

  for (const id of ["toggle-tools", "open", "drawing-menu-button", "undo", "redo", "zoom-button", "save", "toggle-settings"]) {
    assert.match(bar, new RegExp(`id="${id}"`), `the bar has ${id}`);
  }

  for (const id of ["keep", "restart", "replay", "copy-link", "reset", "zoom", "follow"]) {
    assert.doesNotMatch(bar, new RegExp(`id="${id}"`), `${id} is not in the bar`);
    assert.match(menus, new RegExp(`id="${id}"`), `${id} is in a menu`);
  }

  for (const name of ["quality", "pen", "debug"]) {
    assert.match(menus, new RegExp(`data-workbench-tab="${name}"`), `the menu opens ${name}`);
  }
});

test("nothing plays by itself: there is no play, speed or repeat, and the page starts to be drawn on", () => {
  for (const id of ["play", "speed", "loop", "sketch"]) {
    assert.doesNotMatch(page, new RegExp(`id="${id}"`), `${id} is gone`);
  }

  assert.equal(DEFAULT_SETTINGS.content, "freehand");
  assert.equal(DEFAULT_SETTINGS.loop, false);
});

test("the sidebars slide over the paper, which keeps its size, and appear at once for those who want less motion", () => {
  assert.match(styles, /\.stage\s*\{[^}]*position:\s*absolute;\s*inset:\s*0/s, "the paper fills the workspace");
  assert.match(styles, /\.tool-rail, \.panel, #tool-chip \{ transition: transform/, "they slide");
  assert.match(styles, /prefers-reduced-motion: reduce\) \{ \.tool-rail, \.panel, #tool-chip \{ transition: none/, "or appear at once");

  for (const [toggle, controls] of [["toggle-tools", "tool-rail"], ["toggle-settings", "settings-panel"]]) {
    assert.match(page, new RegExp(`id="${toggle}"[^>]*aria-controls="${controls}"[^>]*aria-expanded`), `${toggle} says what it shows`);
  }
});

test("the sidebars and the outline of the tip are painted apart, or every frame of a line would paint both sidebars again", () => {
  assert.match(styles, /\.tool-rail, \.panel, #tool-chip, #tip-outlines \{ will-change: transform; \}/);
});

test("the highlighters are presets of the felt tip, which also takes over how a highlighter was left", () => {
  assert.equal(toolIdOf({ pen: "highlighter", wetTool: "none" }), "felt-tip");
  assert.equal(toolIdOf({ pen: "felt-tip", wetTool: "none" }), "felt-tip");
  assert.equal(toolIdOf({ pen: "highlighter", wetTool: "water" }), "water", "a wet tool comes before the pen under it");
  assert.equal(TOOLS.some(({ id }) => id === "highlighter"), false);

  const { values } = PEN_PRESETS.find(({ name }) => name === "Highlighter, pink");
  const storage = createStorage();

  storage.setItem("pen-playground-tools", JSON.stringify({ highlighter: { ...DEFAULT_SETTINGS, ...values, nibWidth: 7 } }));

  const kept = new ToolMemory(storage).recall("felt-tip");

  assert.equal(kept.pen, "highlighter");
  assert.equal(kept.nibWidth, 7);
  assert.equal(new ToolMemory(createStorage()).recall("felt-tip").pen, "felt-tip", "it starts as a plain felt tip");
});

test("the help for handwriting styles credits PenGPT", async () => {
  const groups = await readFile(new URL("../src/playground/control-groups.js", import.meta.url), "utf8");

  assert.match(groups, /key: "letters".*PenGPT.*github\.com\/greydanus\/pengpt/);
});

test("what the pen is doing is a small island at the bottom of the paper, between the sidebars", () => {
  const [, island] = styles.match(/#workbench\.island \{([^}]*)\}/);

  assert.match(island, /inset: auto calc\(var\(--covered-right\)[^;]*\) var\(--ma-r3\) calc\(var\(--covered-left\)/);
  assert.match(island, /margin-inline: auto/);
  assert.match(island, /will-change: transform/, "or its numbers would paint the sidebars again");
});

test("the note says to have fun as it fades out, over paper that is there already", async () => {
  const main = await readFile(new URL("../src/playground/main.js", import.meta.url), "utf8");
  const [, seconds] = styles.match(/#compiling\.leaving \{ animation: note-leaves ([\d.]+)s both; \}/);
  const [, milliseconds] = main.match(/const NOTE_FADES_MS = (\d+);/);

  assert.equal(Number(seconds) * 1000, Number(milliseconds), "it goes when the fade is over");
  assert.match(main, /finish\(\);\s*sayHaveFun\(\);\s*await wait\(NOTE_LINGERS_MS\);[^}]*letNoteGo\(\);/);
  assert.match(styles, /#compiling:not\(\[hidden\], \.leaving\)/, "the paper comes as the note goes");
});

test("the note is stuck down along its top edge, so its shadow only shows further down", () => {
  const [, note] = styles.match(/\n#compiling \{([^}]*)\}/);
  const [, shadow] = styles.match(/#compiling::before \{([^}]*)\}/);

  assert.doesNotMatch(note, /box-shadow|background/, "a shadow all round would lift the top, and a background would hide this one");
  assert.match(shadow, /inset: 0 /);
  assert.match(shadow, /mask: linear-gradient\(transparent \d+%, #000 \d+%\)/);
});

test("the note's shadow falls away from the light, and further in low light", () => {
  const shade = (lightAzimuth, lightElevation = 45) => findShade({ lightAzimuth, lightElevation });
  const [, x, y] = styles.match(/--shade-x, ([\d.]+)\).*--shade-y, ([\d.]+)\)/);
  const start = findShade(DEFAULT_PARAMETERS);

  assert.ok(shade(90).y > 0 && Math.abs(shade(90).x) < 1e-9, "down, with the light at the top");
  assert.ok(shade(0).x < 0 && shade(180).x > 0, "to the other side than the light");
  assert.ok(shade(270).y < 0, "and under the note, with the light at the bottom");
  assert.ok(shade(90, 25).y > shade(90, 60).y);
  assert.equal(start.x.toFixed(3), x, "the style sheet starts with the usual light");
  assert.equal(start.y.toFixed(3), y);
});

test("the shortcut hides whatever is out, or brings both back, and the page remembers", () => {
  assert.deepEqual(flipBoth({ tools: true, settings: true }), { tools: false, settings: false });
  assert.deepEqual(flipBoth({ tools: false, settings: true }), { tools: false, settings: false });
  assert.deepEqual(flipBoth({ tools: false, settings: false }), { tools: true, settings: true });

  const storage = createStorage();

  savePanels({ tools: false, settings: true, tab: "light", handwriting: true }, storage);
  assert.deepEqual(loadPanels(storage), { tools: false, settings: true, tab: "light", handwriting: true });
  storage.setItem("pen-playground-panels", '{"tools":"no"}');
  assert.equal(loadPanels(storage).tools, true, "what makes no sense is left out");
});

test("the settings are three tabs, each naming its panel", () => {
  const settings = between('<aside id="settings-panel"', "</aside>");

  for (const name of ["tool", "paper", "light"]) {
    const [, controls] = settings.match(new RegExp(`role="tab" id="tab-${name}" data-tab="${name}" aria-controls="([\\w-]+)"`)) ?? [];

    assert.ok(controls, `there is a ${name} tab`);
    assert.match(settings, new RegExp(`id="${controls}"[^>]*role="tabpanel" aria-labelledby="tab-${name}"`), "it has its panel");
  }

  for (const id of ["save-pen", "save-paper", "calligraphy", "write"]) {
    assert.match(settings, new RegExp(`id="${id}"`), `the panel keeps ${id}`);
  }
});

test("every tool starts from a preset of its own, and remembers how it was left", () => {
  const storage = createStorage();
  const memory = new ToolMemory(storage);

  assert.equal(TOOLS.length, 13);

  for (const { id, starts } of TOOLS) {
    assert.ok(PEN_PRESETS.some(({ name }) => name === starts), `${starts} is a preset`);

    if (id !== "handwriting") {
      assert.equal(toolIdOf(memory.recall(id)), id, `${id} starts as itself`);
    }
  }

  memory.keep("gel", { ...DEFAULT_SETTINGS, ...memory.recall("gel"), nibWidth: 1.23 });
  assert.equal(new ToolMemory(storage).recall("gel").nibWidth, 1.23, "also after a reload");
  assert.notEqual(memory.recall("rollerball").nibWidth, 1.23, "and only that one");

  memory.keep("gel", DEFAULT_SETTINGS);
  assert.equal(memory.recall("gel").pen, "gel", "never as another tool");
});

test("Text is written with the last pen in use, and keeps its own hand", () => {
  const storage = createStorage();
  const memory = new ToolMemory(storage);
  const use = (id, values = {}) => memory.keep(id, { ...DEFAULT_SETTINGS, ...memory.recall(id), ...values });

  use("handwriting", { letterSize: 9, slant: 3 });
  use("gel", { inkColor: "#123456", nibWidth: 0.8, letterSize: 4 });

  for (const id of ["water", "embossing-tool", "smudge", "eraser"]) {
    use(id);
  }

  use("felt-tip", PEN_PRESETS.find(({ name }) => name === "Highlighter, pink").values);

  const { pen, inkColor, nibWidth, letterSize, slant } = new ToolMemory(storage).recall("handwriting");

  assert.deepEqual({ pen, inkColor, nibWidth, letterSize, slant }, { pen: "gel", inkColor: "#123456", nibWidth: 0.8, letterSize: 9, slant: 3 });
  use("handwriting", { inkColor: "#ff0000" });
  assert.equal(memory.recall("handwriting").inkColor, "#ff0000", "one picked in Text stays until you use another pen");
  assert.notEqual(memory.recall("gel").inkColor, "#ff0000");
});

test("hard tips bend the sheet, less than the embossing tool does, and soft ones do not", () => {
  const settings = { ...DEFAULT_SETTINGS, nibWidth: 0.5 };
  const dipOf = (pen, more = {}) => PENS[pen].delivery({ ...settings, ...more }).bending?.fullDip ?? 0;

  for (const pen of ["rollerball", "gel", "fountain-pen"]) {
    assert.ok(dipOf(pen) > 0 && dipOf(pen) < dipOf("embossing-tool") / 3, pen);
    assert.ok(dipOf(pen, { impression: 3 }) > dipOf(pen), `${pen} follows Dent depth`);
    assert.equal(dipOf(pen, { impression: 0 }), 0);
  }

  assert.ok(dipOf("fountain-pen") < dipOf("rollerball"));
  assert.deepEqual(["felt-tip", "highlighter", "smudge"].map((pen) => dipOf(pen)), [0, 0, 0]);
});

test("a tip crushes the paper by its force and the area that carries it", () => {
  const squeeze = (pen, pressure = 0.5, more = {}) => {
    const settings = { ...DEFAULT_SETTINGS, nibWidth: 0.5, ...more };
    const medium = PENS[pen];

    return findSqueeze(medium.delivery(settings).crushing, medium.footprint(settings, pressure), pressure);
  };

  assert.ok(squeeze("gel", 0.5, { nibWidth: 0.3 }) > squeeze("gel", 0.5, { nibWidth: 1 }), "a finer ball goes deeper");
  assert.ok(squeeze("gel", 0.9) > squeeze("gel", 0.5));
  assert.equal(squeeze("gel", 0.02), 0, "the lightest touch springs back");
  assert.equal(squeeze("gel", 0.5, { impression: 0 }), 0);
  assert.ok(squeeze("fountain-pen", 1, { flex: 1 }) < squeeze("fountain-pen", 1, { flex: 0 }), "tines that spread go less deep");
  assert.ok(squeeze("felt-tip", 0.5, { nibWidth: 1, tipThickness: 1 }) === 0);
  assert.ok(squeeze("highlighter", 1, { nibWidth: 5, tipThickness: 0.22 }) === 0);
});

test("grooves under a ballpoint are as deep as the measured ones", () => {
  const sheet = { ...DEFAULT_SETTINGS, paperWeight: 80, softness: 0.35, impression: 1 };
  const crushing = describeCrushing(sheet, 1);
  const bending = describeBending(sheet, 0.5, 1, WRITING_PAD);
  const goPast = (amount, limit) => Math.max(amount - limit, 0) ** 2 / Math.max(amount, limit);

  for (const [force, measured] of [[2.1, 45], [4.1, 90]]) {
    const squeeze = findSqueeze(crushing, { across: 0.5, along: 0.5 }, force);
    const crushed = (crushing.deepest * squeeze) / (1 + squeeze ** 4) ** 0.25;
    const bent = 0.7 * goPast(findDip(bending, force), bending.elasticLimit);
    const depth = 1000 * (crushed + bent);

    assert.ok(Math.abs(depth - measured) < measured * 0.15, `${depth.toFixed(0)} microns at ${force} N, measured ${measured}`);
  }
});

test("a finger reaches as far as its radius says, and ink moves in an even number of hops", () => {
  assert.equal(PENS.smudge.footprint({ wetRadius: 7 }).across, 7);
  assert.equal(findBlownDistance(1, 0.5), 5 * findBlownDistance(1, 0.1));

  for (const [distance, radius] of [[0.001, 5], [3, 5], [40, 1], [500, 1]]) {
    const hops = countHops(distance, radius);

    assert.ok(hops >= 2 && hops <= 24 && hops % 2 === 0, `${hops} hops`);
  }
});

test("the outline of water and blow is as wide as they reach", () => {
  for (const wetTool of ["water", "blow"]) {
    const { across, along } = findOwnFootprint(PENS["fountain-pen"], { ...DEFAULT_SETTINGS, wetTool, wetRadius: 7 }, 0.5, 0);

    assert.deepEqual([across, along], [7, 7]);
  }

  assert.ok(findOwnFootprint(PENS["fountain-pen"], { ...DEFAULT_SETTINGS, wetTool: "none", wetRadius: 7 }, 0.5, 0).across < 1);
});

test("a link that names no pen gives the usual one, not the water brush", () => {
  const { pen, wetTool, inkColor } = readLink("#write=Hello");

  assert.deepEqual({ pen, wetTool, inkColor }, { pen: DEFAULT_SETTINGS.pen, wetTool: "none", inkColor: DEFAULT_SETTINGS.inkColor });
});

test("a drawing is kept before another takes its place, and only if it changed", async () => {
  const playground = { edits: 0, blank: false, qualityName: "high" };
  const saved = [];
  const file = new DrawingFile(playground, {
    async save(quality, onProgress, which) {
      saved.push(which);

      return 7;
    },
  });

  await file.makeWay();
  assert.equal(saved.length, 0, "nothing was drawn");

  playground.edits = 2;
  await file.makeWay();
  assert.deepEqual(saved, [{ id: undefined, name: "Untitled" }]);

  file.rename("Owl");
  await file.makeWay();
  assert.deepEqual(saved[1], { id: 7, name: "Owl" }, "it stays the same drawing");
  await file.makeWay();
  assert.equal(saved.length, 2);
});

test("if a drawing cannot be kept, the first try says so and the next goes on", async () => {
  const playground = { edits: 0, blank: false, qualityName: "high" };
  const file = new DrawingFile(playground, { save: () => Promise.reject(new Error("no room")) });

  playground.edits = 1;
  await assert.rejects(file.makeWay(), /no room/);
  await file.makeWay();
});

test("every example has its picture for the Drawings screen", async () => {
  for (const { id } of EXAMPLE_GROUPS.flatMap(({ examples }) => examples)) {
    const picture = await readFile(new URL(`../assets/examples/${id}.jpg`, import.meta.url));

    assert.ok(picture.length > 2000, `${id} has a picture`);
  }
});

test("the model view select has room, so its words are never cut", () => {
  assert.match(page, /<option value="">Off<\/option>/, "the unset choice is short");

  for (const [, selector, body] of styles.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (selector.includes("#model-view")) {
      assert.doesNotMatch(body, /max-(?:inline-)?size|max-width/, "nothing caps the model view select");
    }
  }
});

test("pen and paper tiles keep one line, and carry the whole name in their title", () => {
  assert.match(panel, /button\.title = preset\.name/, "the tile names itself in full");
  assert.match(panel, /createElement\("span", "preset-name", preset\.name\)/, "the visible name is its own span");

  const rule = styles.match(/\.preset-name\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.match(rule, /overflow:\s*hidden/, "a long name is cut, not wrapped");
  assert.match(rule, /text-overflow:\s*ellipsis/, "a cut name ends in an ellipsis");
  assert.match(rule, /white-space:\s*nowrap/, "a name keeps to one line");
});

test("style.css spends almost no raw lengths: what is left is the paper's data and ma's hairlines", () => {
  const withoutComments = styles.replace(/\/\*[\s\S]*?\*\//g, "");
  const raw = [...withoutComments.matchAll(/(?<![\w.-])\d+(?:\.\d+)?(?:px|rem|em|vh|svh|dvh|vw|%|ch)\b/g)];

  assert.ok(raw.length <= 30, `style.css has ${raw.length} raw lengths, not the ~30 it started with`);
});

test("the pencil has a preset for each grade, and softer or harder pressed ones leave more", () => {
  const presets = PEN_PRESETS.filter(({ values }) => values.pen === "pencil");

  assert.deepEqual(presets.map(({ values }) => values.lead), ["4H", "2H", "HB", "B", "2B", "4B", "6B"]);

  const leads = presets.map(({ values }) => PENS.pencil.delivery({ ...DEFAULT_SETTINGS, ...values }).lead);

  leads.slice(1).forEach(({ wear }, index) => assert.ok(wear > leads[index].wear));

  const [narrow, usual] = [0.25, 0.5].map((nibWidth) => PENS.pencil.delivery({ ...DEFAULT_SETTINGS, nibWidth }).lead);

  assert.equal(usual.squeeze, 1);
  assert.equal(narrow.squeeze, 4, "the same force on a quarter of the area");
  assert.deepEqual(PENS.pencil.delivery({ ...DEFAULT_SETTINGS, nibWidth: 0.5, lead: "9Z" }).lead, usual, "a grade it does not know is an HB");
});

test("a crayon leaves wax and no ink, and a school crayon hides less than an artist's", () => {
  const [artist, school] = ["artist", "school"].map((wax) => PENS.crayon.delivery({ ...DEFAULT_SETTINGS, pen: "crayon", wax, inkColor: "#c8152a", nibWidth: 3 }));

  assert.ok(leavesLine(PENS.crayon, DEFAULT_SETTINGS));
  assert.equal(artist.fullFilm, 0);
  assert.ok(artist.wax.hides > school.wax.hides);
  assert.ok(artist.wax.absorbs[0] < artist.wax.absorbs[1], "red wax takes up green light");
  assert.ok(artist.wax.absorbs.every(Number.isFinite));
  assert.deepEqual(PENS.crayon.delivery({ ...DEFAULT_SETTINGS, wax: "candle" }).wax, PENS.crayon.delivery({ ...DEFAULT_SETTINGS, wax: "artist" }).wax);
});

test("a coloured pencil leaves wax with a finer grain than a crayon", () => {
  const pencil = PENS["coloured-pencil"].delivery({ ...DEFAULT_SETTINGS, inkColor: "#d8202e", nibWidth: 0.8 });
  const crayon = PENS.crayon.delivery({ ...DEFAULT_SETTINGS, inkColor: "#d8202e", nibWidth: 3 });

  assert.ok(leavesLine(PENS["coloured-pencil"], DEFAULT_SETTINGS));
  assert.ok(pencil.wax.ridesOver < crayon.wax.ridesOver);
  assert.ok(pencil.crushing && !crayon.crushing, "only its narrow tip dents the paper");
  assert.deepEqual(pencil.wax.absorbs, crayon.wax.absorbs);
});

test("Text can be written with a pencil, which keeps its grade", () => {
  const memory = new ToolMemory(createStorage());

  memory.keep("pencil", { ...DEFAULT_SETTINGS, ...memory.recall("pencil"), lead: "4B" });
  assert.deepEqual([memory.recall("handwriting").pen, memory.recall("handwriting").lead], ["pencil", "4B"]);
});

test("the eraser works the sheet and leaves no line, and Sketch and the SVG renderer pass it by", () => {
  const { eraser, smudge } = PENS;

  assert.ok(eraser.isWet);
  assert.equal(leavesLine(eraser, DEFAULT_SETTINGS), false);
  assert.equal(eraser.footprint({ wetRadius: 7 }).across, 7);
  assert.equal(eraser.delivery({ wetStrength: 1.5 }).rubsOut, 1.5);
  assert.equal(eraser.delivery({}).smears, undefined, "it does not drag ink along");
  assert.equal(smudge.delivery({}).rubsOut, undefined);
});

test("the eraser is kept in the menu of the pencil, and has no button of its own", () => {
  assert.equal(findRailId("eraser"), "pencil");

  for (const { id, within } of TOOLS) {
    assert.equal(findRailId(id), within ?? id);
    assert.equal(findToolById(findRailId(id)).within, undefined, "the other one is on the rail");
  }

  assert.deepEqual(TOOLS.filter(({ within }) => within).map(({ id }) => id), ["coloured-pencil", "eraser"]);
  assert.deepEqual(listFamily("eraser").map(({ id }) => id), ["pencil", "coloured-pencil", "eraser"]);
  assert.deepEqual(listFamily("gel").map(({ id }) => id), ["gel"]);
});

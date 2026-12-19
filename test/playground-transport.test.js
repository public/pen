import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* The paper keeps the controls a person needs while drawing. Everything else lives in the Playback
   and view sheet, so the drawing gets the room and one line of controls has one height. These read
   the page, its stylesheet and the panel's builder without a browser. */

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

function button(tag) {
  const found = tag.match(/<button\b[^>]*>/);

  assert.ok(found, `the expected button is in the page: ${tag}`);

  return found[0];
}

const transport = between('<section class="transport"', "</section>");
const workbench = between('<dialog id="workbench" class="ma-sheet"', "</dialog>");

test("the paper carries only the few controls drawing needs", () => {
  for (const id of ["play", "save", "restart", "workbench-tab-playback", "workbench-tab-view", "workbench-tab-pen", "text", "sketch", "replay", "freehand-hint", "calligraphy", "calligraphy-label"]) {
    assert.match(transport, new RegExp(`id="${id}"`), `the transport keeps ${id}`);
  }

  for (const id of ["open", "speed", "loop", "copy-link", "zoom", "follow", "model-view", "motion-graph", "line-graph"]) {
    assert.doesNotMatch(transport, new RegExp(`id="${id}"`), `${id} is not on the paper's edge`);
  }

  // The transport is inside the stage, so it sits on the paper rather than in a row of its own under it.
  const stage = page.indexOf('<main class="stage">');
  const end = page.indexOf("</main>");
  const start = page.indexOf('<section class="transport"');

  assert.ok(stage < start && start < end, "the transport is inside the paper's stage");
  assert.match(styles, /--pen-stage:\s*88svh/, "the paper keeps most of a phone screen");
  assert.match(styles, /\.transport\s*\{[^}]*position:\s*absolute/s, "the transport floats on the paper's edge");
});

test("what to draw and how fast are ma filter chips, pressed and unpressed", () => {
  assert.match(transport, /class="ma-filters[^"]*" role="group" aria-label="What to draw"/);

  for (const content of ["text", "sketch", "freehand"]) {
    const tag = button(transport.match(new RegExp(`<button[^>]*data-content="${content}"[^>]*>`))[0]);

    assert.match(tag, /class="ma-filter"/, `${content} is a ma filter chip`);
    assert.match(tag, /aria-pressed="(?:true|false)"/, `${content} says whether it is chosen`);
  }

  assert.match(workbench, /class="ma-filters" id="speed" role="group" aria-label="Speed"/);

  for (const speed of ["0.25", "0.5", "1", "2", "4", "8"]) {
    const tag = button(workbench.match(new RegExp(`<button[^>]*data-speed="${speed}"[^>]*>`))[0]);

    assert.match(tag, /class="ma-filter"/, `${speed}× is a ma filter chip`);
    assert.match(tag, /aria-pressed="(?:true|false)"/, `${speed}× says whether it is chosen`);
  }
});

test("everything else is in the Playback and view sheet, not loose in a bar", () => {
  for (const id of ["open", "speed", "loop", "copy-link", "zoom", "follow", "model-view", "motion-graph", "line-graph"]) {
    assert.match(workbench, new RegExp(`id="${id}"`), `the sheet holds ${id}`);
  }

  for (const id of ["open", "copy-link"]) {
    assert.match(button(workbench.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))[0]), /class="ma-quiet"/, `${id} is a quiet action`);
  }
});

test("the transport has one filled primary and one style per job", () => {
  const buttons = [...transport.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag);
  const filled = buttons.filter((tag) => !/ma-quiet|ma-filter/.test(tag));

  assert.equal(filled.length, 1, "only one action is filled");
  assert.match(filled[0], /id="play"/, "play or pause is the filled primary");

  for (const tag of buttons) {
    assert.match(tag, /(?:id="play"|class="ma-quiet"|class="ma-filter")/, `every transport button is one of the three jobs: ${tag}`);
  }

  // A control's height on the transport's line is ma's control height; a chip there is not a baseline tall.
  assert.match(styles, /\.transport \.ma-filter\s*\{[^}]*height:\s*calc\(var\(--ma-h\) \* var\(--ma-control\)\)/s, "the chips match the buttons' height");
});

test("an action and a choice read apart: the choices are one group on their own line", () => {
  const actions = between('<div class="transport-row transport-actions">', "</div>");
  const choices = between('<div class="ma-filters transport-choices"', "</div>");

  for (const id of ["play", "save", "restart"]) {
    assert.match(actions, new RegExp(`id="${id}"`), `the ${id} action is in the actions row`);
  }

  assert.match(actions, /role="tablist" aria-label="More controls"/, "the more controls are tabs in the actions row");

  for (const name of ["playback", "view", "pen"]) {
    assert.match(actions, new RegExp(`data-workbench-tab="${name}"`), `the ${name} tab is in the actions row`);
  }

  assert.doesNotMatch(actions, /data-content/, "no choice sits among the actions");
  assert.doesNotMatch(choices, /id="play"/, "the primary action is not in the choice group");

  for (const content of ["text", "sketch", "freehand"]) {
    assert.match(choices, new RegExp(`data-content="${content}"`), `the ${content} choice is in the one filter group`);
  }

  assert.ok(page.indexOf(actions) < page.indexOf(choices), "the actions come first, then their own choice group");
  assert.match(styles, /\.transport-choices\s*\{[^}]*padding-block-start:\s*var\(--ma-h\)/s, "the choices start on their own line below the actions");
  assert.match(styles, /\.transport-choices\s*\{[^}]*box-shadow:\s*var\(--pen-rule-above\)/s, "a rule sets the choices off from the actions");
});

test("the model view select has room, so its words are never cut", () => {
  assert.match(workbench, /<option value="">Off<\/option>/, "the unset choice is short");
  assert.match(styles, /#zoom,\s*#model-view\s*\{[^}]*inline-size:\s*100%/s, "the select takes the sheet's width");

  for (const rule of styles.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const [, selector, body] = rule;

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

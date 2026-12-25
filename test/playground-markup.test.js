import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

/* The playground's chrome is built on ma, vendored in vendor/ma. These read the page and its stylesheet without a
   browser: that ma is linked and its fonts self-host, that every id the scripts look up is still there, and that
   pen's old stylesheet, which ma replaces, is gone. */

const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
const styles = await readFile(new URL("../style.css", import.meta.url), "utf8");
const panel = await readFile(new URL("../src/playground/control-panel.js", import.meta.url), "utf8");
const scripts = await readdir(new URL("../src/playground", import.meta.url));

function idsLookedUp(source) {
  const found = new Set();

  for (const pattern of [/byId\("([\w-]+)"\)/g, /getElementById\("([\w-]+)"\)/g]) {
    for (const [, id] of source.matchAll(pattern)) {
      found.add(id);
    }
  }

  return found;
}

test("the page links ma, then pen's own stylesheet", () => {
  const ma = page.indexOf('<link rel="stylesheet" href="vendor/ma/ma.css"');
  const pen = page.indexOf('<link rel="stylesheet" href="style.css"');

  assert.notEqual(ma, -1, "index.html links vendor/ma/ma.css");
  assert.notEqual(pen, -1, "index.html links style.css");
  assert.ok(ma < pen, "ma's stylesheet comes before pen's, so pen's overrides are unlayered on top");
});

test("the fonts are ma's own: no font CDN, no preconnect, no @font-face in pen's stylesheet", () => {
  for (const external of ["fonts.googleapis.com", "fonts.gstatic.com", "preconnect", "use.typekit"]) {
    assert.doesNotMatch(page, new RegExp(external), `index.html does not reach ${external}`);
  }

  assert.doesNotMatch(styles, /@font-face/, "style.css adds no font of its own");
  assert.doesNotMatch(styles, /Jost/, "the old Jost face is gone");
});

test("every id the scripts look up is in the page", async () => {
  const wanted = new Set();
  const idLiterals = /id="([\w-]+)"/g;

  for (const file of scripts) {
    const source = await readFile(new URL(`../src/playground/${file}`, import.meta.url), "utf8");

    for (const id of idsLookedUp(source)) {
      wanted.add(id);
    }
  }

  for (const [, id] of page.matchAll(idLiterals)) {
    wanted.delete(id);
  }

  assert.deepEqual([...wanted], [], `index.html keeps the ids the scripts look up: missing ${[...wanted].join(", ")}`);
});

test("the scripts' data attributes and the Save form's fields are still in the page", () => {
  for (const attribute of ["data-view", "data-legend", "data-hint", "data-quality-note", "data-svg-note", "data-note"]) {
    assert.match(page, new RegExp(attribute), `index.html keeps ${attribute}`);
  }

  for (const name of ["quality", "size", "paper"]) {
    assert.match(page, new RegExp(`<select name="${name}">`), `the Save form still has its ${name} choice`);
  }
});

test("the page builds on ma's parts", () => {
  assert.match(page, /<aside id="settings-panel" class="panel"/, "the settings panel is there");
  assert.match(page, /id="pen-presets" class="presets"/, "the pens are a group of tiles");
  assert.match(page, /<dl class="ma-facts">/, "the readouts are ma's facts");
  assert.match(panel, /"ma-details setting-group"/, "the setting groups are ma's details");
  assert.match(page, /<div id="problem" class="ma-callout" data-tone="problem"/, "a problem is ma's callout");

  for (const id of ["save-panel", "workbench"]) {
    assert.match(page, new RegExp(`<dialog id="${id}" class="ma-sheet"`), `${id} is an ma sheet`);
  }

  const drawings = page.slice(page.indexOf('<dialog id="saved-drawings"'));

  assert.match(drawings, /<form method="dialog"><button type="submit"[^>]*>Back to the page/, "the Drawings screen has a native way back");
});

test("the page's name fits the bar, not a page headline", () => {
  assert.match(page, /<h1 class="playground-title">Pen<\/h1>/, "the bar has the page's name");

  const rule = styles.match(/\.playground-title\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.doesNotMatch(rule, /--ma-display-1-size/, "the page display step is too tall for the bar");
  assert.match(rule, /line-height:\s*var\(--ma-lh\)/, "its line is a whole baseline");
});

test("pen's own stylesheet holds no old palette and no font stack", () => {
  for (const token of ["--card:", "--ink:", "--quiet:", "--line:", "--wash:", "--leather:", "--sheet:"]) {
    assert.doesNotMatch(styles, new RegExp(token.replace(":", "\\s*:")), `style.css no longer declares ${token.slice(0, -1)}`);
  }

  for (const [, family] of styles.matchAll(/font-family:\s*([^;]+)/g)) {
    assert.match(family, /^var\(--ma-/, `style.css takes its type from ma's voices, not ${family.trim()}`);
  }

  for (const name of ["--ma-lh", "--ma-h", "--ma-fg", "--ma-rule", "--ma-sans"]) {
    assert.match(styles, new RegExp(`var\\(${name}\\)`), `style.css builds on ${name}`);
  }
});

test("the page carries no inline style of its own", () => {
  assert.doesNotMatch(page, /\sstyle="/, "index.html has no style attribute (a strict CSP stays possible)");
  assert.doesNotMatch(page, /<style[\s>]/, "index.html has no style element");
});

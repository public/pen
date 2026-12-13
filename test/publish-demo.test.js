import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/* The demo on GitHub Pages is only what .github/workflows/publish-demo.yml copies. Everything the
   page links from this repository must be among it, or the live page loses it (as it once lost ma). */

const workflow = fs.readFileSync(new URL("../.github/workflows/publish-demo.yml", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

/** The top-level files and folders the workflow copies into the site. */
function copied() {
  const names = new Set();

  for (const [, args] of workflow.matchAll(/cp\s+(?:-R\s+)?([^\n]+?)\s+site\/?\S*\s*$/gm)) {
    for (const name of args.split(/\s+/)) {
      names.add(name.split("/")[0]);
    }
  }

  return names;
}

test("the demo copies everything the page links from the repository", () => {
  const have = copied();
  const local = [...html.matchAll(/(?:href|src)="([^"#:]+)"/g)].map(([, path]) => path.replace(/^\.\//, "")).filter((path) => path && !path.startsWith("/"));

  assert.ok(local.length > 0, "the page links local files");

  for (const path of local) {
    assert.ok(have.has(path.split("/")[0]), `${path} is linked by index.html but not copied by publish-demo.yml`);
  }
});

test("the demo copies vendored ma, which the page's styles and fonts come from", () => {
  assert.ok(copied().has("vendor"));
  assert.match(html, /vendor\/ma\/ma\.css/);
});

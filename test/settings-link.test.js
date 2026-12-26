import test from "node:test";
import assert from "node:assert/strict";

import { chooseSettings, describeInLink, linkSketch, readLink, readSketch, rememberForReload } from "../src/playground/settings-link.js";
import { DEFAULT_SETTINGS, loadSettings } from "../src/playground/settings.js";

function reload(settings) {
  let saved;
  let address = "#pen=royal-blue&renderer=webgl";

  rememberForReload(settings, {
    save(value) {
      saved = JSON.parse(JSON.stringify(value));
    },
    show(value) {
      address = value;
    },
  });

  return { saved, address };
}

test("a renderer picked before a reload is saved and written into the address", () => {
  const settings = { ...DEFAULT_SETTINGS, renderer: "svg" };
  const { saved, address } = reload(settings);

  assert.match(address, /(?:^#|&)renderer=svg(?:&|$)/);
  assert.equal(chooseSettings(saved, address).renderer, "svg", "the old link does not bring WebGL back");
});

test("a reload writes every changed setting, not just the renderer", () => {
  const settings = { ...DEFAULT_SETTINGS, renderer: "webgl", text: "Reset me", pen: "gel" };
  const { saved, address } = reload(settings);
  const reloaded = chooseSettings(saved, address);

  assert.equal(reloaded.renderer, "webgl");
  assert.equal(reloaded.text, "Reset me");
  assert.equal(reloaded.pen, "gel");
});

test("a reload of the defaults clears an address that still names an old renderer", () => {
  const { saved, address } = reload({ ...DEFAULT_SETTINGS });

  assert.equal(address, "");
  assert.equal(chooseSettings(saved, address).renderer, DEFAULT_SETTINGS.renderer);
});

test("a link that names a renderer still chooses it", () => {
  const remembered = { ...DEFAULT_SETTINGS, renderer: "webgl" };

  assert.equal(chooseSettings(remembered, "#write=Hello&renderer=svg").renderer, "svg");
  assert.equal(chooseSettings(remembered, "#write=Hello&renderer=webgl").renderer, "webgl");
  assert.equal(chooseSettings(remembered, "#write=Hello&renderer=auto").renderer, "auto");
});

test("a link without a renderer leaves the viewer's own renderer alone", () => {
  for (const renderer of ["webgl", "svg", "auto"]) {
    const remembered = { ...DEFAULT_SETTINGS, renderer };
    const chosen = chooseSettings(remembered, "#write=Hello");

    assert.equal(chosen.renderer, renderer);
    assert.equal(chosen.text, "Hello");
  }
});

test("a link can open the Sketch screen, with or without a page behind it", () => {
  assert.equal(readSketch("#sketch=flow-field"), "flow-field");
  assert.equal(readSketch("#sketch"), "", "the last one");
  assert.equal(readSketch("#write=Hello"), null);

  assert.equal(readLink("#sketch=flow-field"), null, "it asks nothing of the page");
  assert.equal(readLink("#sketch=flow-field&write=Hello").text, "Hello");

  for (const sketch of ["flow-field", "", null]) {
    const link = linkSketch(sketch, "write=Hello");

    assert.equal(readSketch(link), sketch);
    assert.equal(readLink(link).text, "Hello");
  }

  assert.equal(linkSketch("owl", ""), "sketch=owl");
});

test("pressure smoothing stored under its old name is not read", () => {
  const storage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => JSON.stringify({ pressureSmoothing: 0.05 }) };

  try {
    assert.equal(loadSettings().pressureLag, 0.01);
  } finally {
    globalThis.localStorage = storage;
  }
});

test("a link with the old pressure smoothing name leaves the default", () => {
  assert.equal(readLink("#draw&pressureSmoothing=0.05").pressureLag, DEFAULT_SETTINGS.pressureLag);
});

test("a link carries a changed pressure lag", () => {
  const link = describeInLink({ ...DEFAULT_SETTINGS, pressureLag: 0.1 });

  assert.equal(readLink(link).pressureLag, 0.1);
});

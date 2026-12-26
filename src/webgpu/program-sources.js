/** Every GLSL vertex/fragment pair the app sends to WebGPU, in translation order. */
import { FULLSCREEN_VERTEX } from "../simulation/gl.js";
import * as ink from "../simulation/ink-simulation.js";
import * as felt from "../simulation/felt-tip.js";
import * as drying from "../simulation/ink-drying.js";
import * as finish from "../simulation/ink-finish.js";
import * as wet from "../simulation/wet-tiles.js";
import * as surface from "../simulation/paper-surface.js";
import * as bent from "../simulation/bent-sheet.js";
import * as finger from "../simulation/fingertip.js";
import * as graphite from "../simulation/graphite.js";
import * as wax from "../simulation/wax.js";
import * as moved from "../simulation/moved-ink.js";
import * as kept from "../simulation/kept-layer.js";
import * as scene from "../renderer/scene-renderer.js";
import * as room from "../renderer/reflected-room.js";
import * as overlay from "../playground/model-overlay.js";

/** Returns [{ label, vertex, fragment }] in the stable order stored in src/webgpu/shaders.js. */
export function programSources() {
  const V = FULLSCREEN_VERTEX;
  const G = wet.GRID_VERTEX;
  const sources = [];
  const pair = (label, vertex, fragment) => sources.push({ label, vertex, fragment });

  pair("paper", G, ink.PAPER_FRAGMENT);
  pair("stamp", ink.STAMP_VERTEX, ink.STAMP_FRAGMENT);
  pair("shape", G, ink.SHAPE_FRAGMENT);
  pair("step", G, ink.STEP_FRAGMENT);
  pair("optics", G, ink.OPTICS_FRAGMENT);
  pair("dent", G, ink.DENT_FRAGMENT);
  pair("cover", G, ink.COVER_FRAGMENT);
  pair("copy", G, ink.COPY_FRAGMENT);
  pair("wetTool", G, ink.WET_TOOL_FRAGMENT);
  pair("moveInk", G, moved.MOVE_FRAGMENT);
  pair("wearCover", G, moved.WEAR_FRAGMENT);
  pair("graphite", G, graphite.GRAPHITE_FRAGMENT);
  pair("rubGraphite", G, graphite.RUB_FRAGMENT);
  pair("wax", G, wax.WAX_FRAGMENT);
  pair("rubWax", G, wax.RUB_WAX_FRAGMENT);
  pair("skinWax", G, finger.SKIN_WAX_FRAGMENT);
  pair("smearWax", G, finger.SMEAR_WAX_FRAGMENT);
  pair("skinInk", G, finger.SKIN_INK_FRAGMENT);
  pair("smearInk", G, finger.SMEAR_INK_FRAGMENT);
  pair("skinGraphite", G, finger.SKIN_GRAPHITE_FRAGMENT);
  pair("smearGraphite", G, finger.SMEAR_GRAPHITE_FRAGMENT);
  pair("feltCarry", V, felt.CARRY_FRAGMENT);
  pair("dryingKeep", G, drying.KEEP_FRAGMENT);
  pair("finishKeep", G, finish.KEEP_FRAGMENT);
  pair("finishShow", G, finish.SHOW_FRAGMENT);
  pair("tilesBlock", wet.SEARCH_VERTEX, wet.BLOCK_FRAGMENT);
  pair("tilesTile", wet.SEARCH_VERTEX, wet.TILE_FRAGMENT);
  pair("paperFibre", surface.FIBRE_VERTEX, surface.FIBRE_FRAGMENT);
  pair("paperHeight", V, surface.HEIGHT_FRAGMENT);
  pair("paperSlope", V, surface.SLOPE_FRAGMENT);
  pair("bentBend", bent.BEND_VERTEX, bent.BEND_FRAGMENT);
  pair("bentRound", V, bent.ROUND_FRAGMENT);
  pair("bentDepth", V, bent.DEPTH_FRAGMENT);
  pair("keptWriteOver", G, kept.WRITE_OVER_FRAGMENT);

  for (const inked of [false, true]) {
    for (const normals of [null, "paper", "shine"]) {
      const label = `scene_${inked ? "Inked" : "Blank"}_${normals ?? "Color"}`;
      pair(label, scene.TILES_VERTEX, scene.writeSceneFragment(inked, normals));
    }
  }

  pair("modelOverlay", V, overlay.OVERLAY_FRAGMENT);
  for (const group of overlay.OVERLAY_GROUPS) {
    for (const view of group.views) {
      if (view.kind === "normals") continue;
      pair(`measure_${view.id}`, G, overlay.writeMeasureFragment(view));
    }
  }

  pair("roomPhoto", V, room.PHOTO_FRAGMENT);
  pair("roomCube", V, room.ROOM_FRAGMENT);
  pair("roomBlur", V, room.BLUR_FRAGMENT);

  return sources;
}

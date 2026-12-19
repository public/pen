/**
 * Takes the ink off a sheet and puts it back exactly, wet or dry. Only blocks of cells that hold something are kept, as most of a sheet is bare.
 * On a finer or coarser grid the ink is redrawn at the new size, and on another size of sheet it stays the same distance from the middle.
 */
import { createTarget, createTexture, deleteTarget } from "./gl.js";

const BLOCK_CELLS = 16;

/** The textures that ink on the sheet depends on. Both targets of a pair must hold the same before the next step. */
function listLayers(simulation) {
  const { gl, state, spare, shape, spareShape, dents, bentSheet, cover, hasCover, finish, drying } = simulation;
  const layers = [
    { name: "state", targets: [state, spare], formats: [simulation.stateFormat, simulation.stateFormat, simulation.stateFormat, simulation.stateFormat] },
    { name: "shape", targets: [shape, spareShape], formats: [simulation.stateFormat] },
    { name: "dents", targets: [dents], formats: [gl.RG16F], options: { filter: gl.LINEAR } },
  ];

  if (bentSheet.isBent) {
    layers.push({ name: "bent", targets: [bentSheet.target], grid: bentSheet, formats: [gl.R16F] });
  }

  if (hasCover) {
    layers.push({ name: "cover", targets: [cover.target], formats: [gl.RGBA16F, gl.RGBA16F, gl.RGBA16F] });
  }

  if (finish.hasKept) {
    layers.push({ name: "finish", targets: [finish.kept.target], formats: [gl.RGBA8, gl.RGBA8, gl.RGBA16F, gl.RGBA16F] });
  }

  if (drying.hasKept) {
    layers.push({ name: "drying", targets: [drying.kept.target], formats: [gl.RGBA16F, gl.RGBA16F, gl.RGBA16F] });
  }

  return layers;
}

function formatBytes(gl, format) {
  if (format === gl.RGBA32F) return 16;
  if (format === gl.RGBA16F) return 8;
  if (format === gl.RGBA8) return 4;
  if (format === gl.RG32F) return 8;
  if (format === gl.R16F) return 2;
  if (format === gl.R32F) return 4;
  return 4;
}

export function estimateGpuSnapshotBytes(simulation) {
  let bytes = 0;

  for (const { formats = [], grid = simulation } of listLayers(simulation)) {
    for (const format of formats) {
      bytes += grid.width * grid.height * formatBytes(simulation.gl, format);
    }
  }

  return bytes;
}

function wholeSheetRuns(simulation) {
  const { page } = simulation;

  return simulation.inkedTiles.listRuns({ left: -page.width / 2, right: page.width / 2, bottom: -page.height / 2, top: page.height / 2 }, true);
}

function unionRegion(first, second) {
  if (!first) return second;
  if (!second) return first;

  return {
    x0: Math.min(first.x0, second.x0),
    y0: Math.min(first.y0, second.y0),
    x1: Math.max(first.x1, second.x1),
    y1: Math.max(first.y1, second.y1),
  };
}

/** The cells in each block, from the bottom left. Blocks at the far edges can be smaller. */
function measureBlock(block, width, height) {
  const across = Math.ceil(width / BLOCK_CELLS);
  const x = (block % across) * BLOCK_CELLS;
  const y = Math.floor(block / across) * BLOCK_CELLS;

  return { x, y, width: Math.min(BLOCK_CELLS, width - x), height: Math.min(BLOCK_CELLS, height - y) };
}

function holdsAnything(numbers, width, { x, y, width: blockWidth, height: blockHeight }, originX, originY) {
  for (let row = y; row < y + blockHeight; row += 1) {
    const start = ((row - originY) * width + (x - originX)) * 4;

    for (let index = start; index < start + blockWidth * 4; index += 1) {
      if (numbers[index] !== 0) {
        return true;
      }
    }
  }

  return false;
}

function packTexture(pixels, sheetWidth, sheetHeight, region) {
  const across = Math.ceil(sheetWidth / BLOCK_CELLS);
  const regionWidth = region.x1 - region.x0;
  const blocks = [];
  let length = 0;

  for (let blockY = Math.floor(region.y0 / BLOCK_CELLS); blockY <= Math.floor((region.y1 - 1) / BLOCK_CELLS); blockY += 1) {
    for (let blockX = Math.floor(region.x0 / BLOCK_CELLS); blockX <= Math.floor((region.x1 - 1) / BLOCK_CELLS); blockX += 1) {
      const block = blockY * across + blockX;
      const place = measureBlock(block, sheetWidth, sheetHeight);

      if (holdsAnything(pixels, regionWidth, place, region.x0, region.y0)) {
        blocks.push(block);
        length += place.width * place.height * 4;
      }
    }
  }

  const values = new Float32Array(length);
  let end = 0;

  for (const block of blocks) {
    const { x, y, width, height } = measureBlock(block, sheetWidth, sheetHeight);

    for (let row = y; row < y + height; row += 1) {
      const start = ((row - region.y0) * regionWidth + (x - region.x0)) * 4;

      values.set(pixels.subarray(start, start + width * 4), end);
      end += width * 4;
    }
  }

  return { blocks: Uint32Array.from(blocks), values };
}

function activeRegion(simulation, grid) {
  const { inkedTiles, width, height, cell } = simulation;
  const { columns, rows, inked } = inkedTiles;
  let minColumn = columns;
  let maxColumn = -1;
  let minRow = rows;
  let maxRow = -1;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (inked[row * columns + column]) {
        if (column < minColumn) minColumn = column;
        if (column > maxColumn) maxColumn = column;
        if (row < minRow) minRow = row;
        if (row > maxRow) maxRow = row;
      }
    }
  }

  if (maxColumn < 0) {
    return null;
  }

  const scaleX = grid.width / width;
  const scaleY = grid.height / height;
  const x0 = Math.max(0, Math.floor((minColumn * 2) / cell * scaleX));
  const y0 = Math.max(0, Math.floor((minRow * 2) / cell * scaleY));
  const x1 = Math.min(grid.width, Math.ceil(((maxColumn + 1) * 2) / cell * scaleX));
  const y1 = Math.min(grid.height, Math.ceil(((maxRow + 1) * 2) / cell * scaleY));

  if (x1 <= x0 || y1 <= y0) {
    return null;
  }

  return {
    x0: Math.floor(x0 / BLOCK_CELLS) * BLOCK_CELLS,
    y0: Math.floor(y0 / BLOCK_CELLS) * BLOCK_CELLS,
    x1: Math.min(grid.width, Math.ceil(x1 / BLOCK_CELLS) * BLOCK_CELLS),
    y1: Math.min(grid.height, Math.ceil(y1 / BLOCK_CELLS) * BLOCK_CELLS),
  };
}

function readTextures(gl, target, { width, height }, region) {
  const packed = [];

  if (!region) {
    for (let index = 0; index < target.textures.length; index += 1) {
      packed.push({ blocks: new Uint32Array(0), values: new Float32Array(0) });
    }

    return packed;
  }

  const regionWidth = region.x1 - region.x0;
  const regionHeight = region.y1 - region.y0;
  const pixels = new Float32Array(regionWidth * regionHeight * 4);
  const asBytes = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.UNSIGNED_BYTE;

  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);

  for (const [index] of target.textures.entries()) {
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + index);

    if (asBytes) {
      const bytes = new Uint8Array(pixels.length);

      gl.readPixels(region.x0, region.y0, regionWidth, regionHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes);

      for (let place = 0; place < bytes.length; place += 1) {
        pixels[place] = bytes[place] / 255;
      }
    } else {
      gl.readPixels(region.x0, region.y0, regionWidth, regionHeight, gl.RGBA, gl.FLOAT, pixels);
    }

    packed.push(packTexture(pixels, width, height, region));
  }

  gl.readBuffer(gl.COLOR_ATTACHMENT0);

  return packed;
}

/** Copies the live dirty layers into GPU targets, with the same formats and metadata. */
export function takeGpuInk(simulation) {
  const { gl } = simulation;
  const layers = {};
  const regions = {};
  let bytes = 0;

  const runs = wholeSheetRuns(simulation);
  const page = simulation.page;

  if (runs.length === 0) {
    return {
      width: simulation.width,
      height: simulation.height,
      page,
      clock: simulation.clock,
      wetAreas: structuredClone(simulation.wetAreas),
      weakSpots: structuredClone(simulation.weakSpots),
      inkedPlaces: structuredClone(simulation.inkedPlaces),
      inkedRuns: [],
      markedMargin: simulation.markedMargin,
      hasCover: simulation.hasCover,
      bentGrid: simulation.bentSheet.isBent ? { width: simulation.bentSheet.width, height: simulation.bentSheet.height } : null,
      hasKeptFinish: simulation.finish.hasKept,
      hasKeptDrying: simulation.drying.hasKept,
      layers: {},
      regions: {},
      gpu: true,
      blank: true,
      bytes: 0,
    };
  }

  try {
    for (const { name, targets, grid = simulation, formats = [], options = {} } of listLayers(simulation)) {
      const target = createTarget(gl, formats.map((format) => createTexture(gl, grid.width, grid.height, format, options)), { check: false });

      layers[name] = { target, width: grid.width, height: grid.height, formats: [...formats], options };
      regions[name] = activeRegion(simulation, grid);
      bytes += grid.width * grid.height * formats.reduce((sum, format) => sum + formatBytes(gl, format), 0);

      if (!regions[name]) {
        continue;
      }

      const scaleX = grid.width / page.width;
      const rects = [];

      for (let index = 0; index < runs.length; index += 4) {
        const left = Math.max(0, Math.floor((runs[index] + page.width / 2) * scaleX));
        const right = Math.min(grid.width, Math.ceil((runs[index + 1] + page.width / 2) * scaleX));
        const bottom = Math.max(0, Math.floor((runs[index + 2] + page.height / 2) / page.height * grid.height));
        const top = Math.min(grid.height, Math.ceil((runs[index + 3] + page.height / 2) / page.height * grid.height));

        if (right > left && top > bottom) {
          rects.push([left, bottom, right - left, top - bottom]);
        }
      }

      if (rects.length === 0) {
        continue;
      }

      const copyArea = rects.reduce((sum, [, , width, height]) => sum + width * height, 0);
      const full = rects.length > 8 || copyArea >= grid.width * grid.height * 0.4;

      gl.enable(gl.SCISSOR_TEST);

      if (full) {
        gl.scissor(0, 0, grid.width, grid.height);
        simulation.copyTextures(targets[0].textures, target, page, grid, true);
      } else {
        for (const [x, y, width, height] of rects) {
          gl.scissor(x, y, width, height);
          simulation.copyTextures(targets[0].textures, target, page, grid, true);
        }
      }

      gl.disable(gl.SCISSOR_TEST);
    }
  } catch (error) {
    for (const layer of Object.values(layers)) {
      deleteTarget(gl, layer.target);
    }

    throw error;
  }

  return {
    width: simulation.width,
    height: simulation.height,
    page: simulation.page,
    clock: simulation.clock,
    wetAreas: structuredClone(simulation.wetAreas),
    weakSpots: structuredClone(simulation.weakSpots),
    inkedPlaces: structuredClone(simulation.inkedPlaces),
    inkedRuns: wholeSheetRuns(simulation),
    markedMargin: simulation.markedMargin,
    hasCover: simulation.hasCover,
    bentGrid: simulation.bentSheet.isBent ? { width: simulation.bentSheet.width, height: simulation.bentSheet.height } : null,
    hasKeptFinish: simulation.finish.hasKept,
    hasKeptDrying: simulation.drying.hasKept,
    layers,
    regions,
    gpu: true,
    bytes,
  };
}

export function deleteGpuInk(simulation, ink) {
  if (!ink?.gpu) return;

  for (const layer of Object.values(ink.layers)) {
    deleteTarget(simulation.gl, layer.target);
  }
}

export function putGpuInkBack(simulation, ink) {
  const { gl } = simulation;

  simulation.clear();
  simulation.hasCover = ink.hasCover;
  simulation.finish.hasKept = ink.hasKeptFinish;
  simulation.drying.hasKept = ink.hasKeptDrying;

  if (ink.bentGrid) simulation.bentSheet.makeRoom();
  if (ink.hasCover) simulation.cover.makeRoom();
  if (ink.hasKeptFinish) simulation.finish.kept.makeRoom();
  if (ink.hasKeptDrying) simulation.drying.kept.makeRoom();

  for (const { name, targets, grid } of listLayers(simulation)) {
    const source = ink.layers[name];

    if (!source) continue;

    const exact = ink.width === simulation.width && ink.height === simulation.height && ink.page.width === simulation.page.width && ink.page.height === simulation.page.height && (!grid || grid.width === source.width && grid.height === source.height);

    for (const target of targets) {
      simulation.copyTextures(source.target.textures, target, ink.page, grid, exact);
    }
  }

  simulation.bentSheet.changeAll();
  simulation.clock = ink.clock;
  simulation.wetAreas = ink.wetAreas;
  simulation.weakSpots = ink.weakSpots;
  simulation.inkedPlaces = ink.inkedPlaces;
  simulation.markedMargin = ink.markedMargin;
  simulation.wetTiles.fill(1);

  for (let index = 0; index < ink.inkedRuns.length; index += 4) {
    const [left, right, bottom, top] = ink.inkedRuns.slice(index, index + 4);
    simulation.inkedTiles.mark({ left: left + 0.01, right: right - 0.01, bottom: bottom + 0.01, top: top - 0.01 });
  }
}

/** Moves a GPU snapshot into packed CPU data, freeing its GPU targets. */
export function gpuInkToCpu(simulation, ink) {
  const layers = {};

  for (const [name, layer] of Object.entries(ink.layers)) {
    layers[name] = readTextures(simulation.gl, layer.target, layer, ink.regions?.[name] ?? null);
  }

  deleteGpuInk(simulation, ink);

  return {
    ...ink,
    gpu: false,
    bytes: undefined,
    layers,
  };
}

/** Whether a GPU snapshot can be exchanged with the live sheet without copying its textures. */
export function canSwapGpuInk(simulation, ink) {
  if (!ink?.gpu || ink.blank || ink.width !== simulation.width || ink.height !== simulation.height) {
    return false;
  }

  if (ink.page.width !== simulation.page.width || ink.page.height !== simulation.page.height) {
    return false;
  }

  if (simulation.bentSheet.isBent || ink.bentGrid) {
    return false;
  }

  if (simulation.hasCover !== ink.hasCover || simulation.finish.hasKept !== ink.hasKeptFinish || simulation.drying.hasKept !== ink.hasKeptDrying) {
    return false;
  }

  const expected = ["state", "shape", "dents"];

  if (simulation.hasCover) expected.push("cover");
  if (simulation.finish.hasKept) expected.push("finish");
  if (simulation.drying.hasKept) expected.push("drying");

  return expected.every((name) => ink.layers[name]?.target?.textures?.length > 0);
}

/** Exchanges the live targets and metadata with a GPU snapshot, so undo/redo costs no full-page copies. */
export function swapGpuInk(simulation, ink) {
  const oldRegion = activeRegion(simulation, simulation);
  const restoredRegion = ink.regions?.state ?? ink.regions?.shape ?? ink.regions?.dents ?? null;
  const copyRegion = unionRegion(oldRegion, restoredRegion);
  const old = {
    state: simulation.state,
    spare: simulation.spare,
    shape: simulation.shape,
    spareShape: simulation.spareShape,
    dents: simulation.dents,
    cover: simulation.hasCover ? simulation.cover.target : null,
    finish: simulation.finish.hasKept ? simulation.finish.kept.target : null,
    drying: simulation.drying.hasKept ? simulation.drying.kept.target : null,
    clock: simulation.clock,
    wetAreas: simulation.wetAreas,
    weakSpots: simulation.weakSpots,
    inkedPlaces: simulation.inkedPlaces,
    inkedRuns: wholeSheetRuns(simulation),
    markedMargin: simulation.markedMargin,
    hasCover: simulation.hasCover,
    hasKeptFinish: simulation.finish.hasKept,
    hasKeptDrying: simulation.drying.hasKept,
  };
  const restored = {
    clock: ink.clock,
    wetAreas: ink.wetAreas,
    weakSpots: ink.weakSpots,
    inkedPlaces: ink.inkedPlaces,
    inkedRuns: ink.inkedRuns,
    markedMargin: ink.markedMargin,
    hasCover: ink.hasCover,
    hasKeptFinish: ink.hasKeptFinish,
    hasKeptDrying: ink.hasKeptDrying,
  };
  const layerNames = ["state", "shape", "dents"];

  if (simulation.hasCover) layerNames.push("cover");
  if (simulation.finish.hasKept) layerNames.push("finish");
  if (simulation.drying.hasKept) layerNames.push("drying");

  const oldLayers = {};

  for (const name of layerNames) {
    oldLayers[name] = ink.layers[name].target;
  }

  // The primary state and shape targets trade places with the snapshot. Their spare targets stay put and
  // receive one copy so the next simulation step still starts with matching pairs.
  simulation.state = oldLayers.state;
  ink.layers.state.target = old.state;
  simulation.shape = oldLayers.shape;
  ink.layers.shape.target = old.shape;
  simulation.dents = oldLayers.dents;
  ink.layers.dents.target = old.dents;

  if (simulation.hasCover) {
    simulation.cover.target = oldLayers.cover;
    ink.layers.cover.target = old.cover;
  }

  if (simulation.finish.hasKept) {
    simulation.finish.kept.target = oldLayers.finish;
    ink.layers.finish.target = old.finish;
  }

  if (simulation.drying.hasKept) {
    simulation.drying.kept.target = oldLayers.drying;
    ink.layers.drying.target = old.drying;
  }

  if (copyRegion) {
    const { gl } = simulation;

    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(copyRegion.x0, copyRegion.y0, copyRegion.x1 - copyRegion.x0, copyRegion.y1 - copyRegion.y0);
    simulation.copyTextures(simulation.state.textures, old.spare, ink.page, simulation, true);
    simulation.copyTextures(simulation.shape.textures, old.spareShape, ink.page, simulation, true);
    gl.disable(gl.SCISSOR_TEST);
  }

  simulation.clock = restored.clock;
  simulation.wetAreas = restored.wetAreas;
  simulation.weakSpots = restored.weakSpots;
  simulation.inkedPlaces = restored.inkedPlaces;
  simulation.markedMargin = restored.markedMargin;
  simulation.hasCover = restored.hasCover;
  simulation.finish.hasKept = restored.hasKeptFinish;
  simulation.drying.hasKept = restored.hasKeptDrying;
  simulation.inkedTiles.clear();

  for (let index = 0; index < restored.inkedRuns.length; index += 4) {
    const [left, right, bottom, top] = restored.inkedRuns.slice(index, index + 4);
    simulation.inkedTiles.mark({ left: left + 0.01, right: right - 0.01, bottom: bottom + 0.01, top: top - 0.01 });
  }

  simulation.wetTiles.fill(1);
  simulation.recording?.clear();
  simulation.feltTip.clean();
  simulation.wetTouch = null;
  simulation.stampCount = 0;
  simulation.stroke = null;
  simulation.lastStamp = { x: 0, y: 0, at: -Infinity };

  ink.clock = old.clock;
  ink.wetAreas = old.wetAreas;
  ink.weakSpots = old.weakSpots;
  ink.inkedPlaces = old.inkedPlaces;
  ink.inkedRuns = old.inkedRuns;
  ink.markedMargin = old.markedMargin;
  ink.hasCover = old.hasCover;
  ink.hasKeptFinish = old.hasKeptFinish;
  ink.hasKeptDrying = old.hasKeptDrying;
  ink.regions = Object.fromEntries(layerNames.map((name) => [name, oldRegion]));
}

const DEMOTION_CHUNK_ROWS = 256;

/** Prepares a GPU snapshot for lossless copying into packed CPU blocks, a few block rows at a time. */
export function createGpuDemotion(simulation, ink) {
  const { gl } = simulation;
  const names = Object.keys(ink.layers).filter((name) => ink.layers[name]?.target);
  const layers = {};
  let widest = 1;
  let tallest = 1;

  for (const name of names) {
    const layer = ink.layers[name];
    const region = ink.regions?.[name] ?? null;

    if (region) {
      widest = Math.max(widest, region.x1 - region.x0);
      tallest = Math.max(tallest, Math.min(DEMOTION_CHUNK_ROWS, region.y1 - region.y0));
    }

    layers[name] = {
      source: layer,
      region,
      textureIndex: 0,
      nextY: region?.y0 ?? 0,
      packed: layer.target.textures.map(() => ({ blocks: [], chunks: [] })),
    };
  }

  const capacity = widest * tallest * 4;
  const packBuffer = gl.createBuffer();

  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, packBuffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, capacity * 4, gl.STREAM_READ);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);

  return {
    simulation,
    ink,
    names,
    index: 0,
    layers,
    result: {},
    pixels: new Float32Array(capacity),
    bytes: new Uint8Array(capacity),
    packBuffer,
    fence: null,
    pending: null,
    chunk: null,
    done: false,
    failed: false,
  };
}

export function disposeGpuDemotion(job) {
  if (!job) {
    return;
  }

  const { gl } = job.simulation;

  if (job.fence) {
    gl.deleteSync(job.fence);
    job.fence = null;
  }

  if (job.packBuffer) {
    gl.deleteBuffer(job.packBuffer);
    job.packBuffer = null;
  }
}

function finishDemotionLayer(job, name) {
  const layer = job.layers[name];

  job.result[name] = layer.packed.map((packed) => ({
    blocks: Uint32Array.from(packed.blocks),
    chunks: packed.chunks,
  }));
  job.index += 1;
}

function issueDemotionChunk(job) {
  const { gl } = job.simulation;
  const name = job.names[job.index];
  const layer = job.layers[name];
  const region = layer.region;
  const chunkY = layer.nextY;
  const chunkRows = Math.min(DEMOTION_CHUNK_ROWS, region.y1 - chunkY);
  const regionWidth = region.x1 - region.x0;
  const count = regionWidth * chunkRows * 4;
  const format = layer.source.formats?.[layer.textureIndex];
  const asBytes = format === gl.RGBA8;

  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.source.target.framebuffer);
  gl.readBuffer(gl.COLOR_ATTACHMENT0 + layer.textureIndex);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, job.packBuffer);

  if (asBytes) {
    gl.readPixels(region.x0, chunkY, regionWidth, chunkRows, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  } else {
    gl.readPixels(region.x0, chunkY, regionWidth, chunkRows, gl.RGBA, gl.FLOAT, 0);
  }

  job.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  if (!job.fence) {
    job.failed = true;
    return;
  }

  job.pending = { name, layer, region, chunkY, chunkRows, regionWidth, count, asBytes };
}

function takeDemotionChunk(job) {
  const { gl } = job.simulation;
  const pending = job.pending;

  gl.deleteSync(job.fence);
  job.fence = null;
  job.pending = null;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, job.packBuffer);

  if (pending.asBytes) {
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, job.bytes.subarray(0, pending.count));
  } else {
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, job.pixels.subarray(0, pending.count));
  }

  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  job.chunk = { ...pending, row: 0 };
}

function processDemotionBlockRow(job) {
  const chunk = job.chunk;
  const { layer, region, regionWidth, asBytes, chunkRows, chunkY } = chunk;
  const row = chunk.row;
  const height = Math.min(BLOCK_CELLS, chunkRows - row);
  const stripY = chunkY + row;
  const source = asBytes ? job.bytes : job.pixels;
  const across = Math.ceil(layer.source.width / BLOCK_CELLS);
  const packed = layer.packed[layer.textureIndex];

  for (let blockX = region.x0; blockX < region.x1; blockX += BLOCK_CELLS) {
    const width = Math.min(BLOCK_CELLS, layer.source.width - blockX);
    let holds = false;

    for (let r = 0; r < height && !holds; r += 1) {
      const start = ((blockX - region.x0) + (row + r) * regionWidth) * 4;

      for (let index = start; index < start + width * 4; index += 1) {
        if (source[index] !== 0) {
          holds = true;
          break;
        }
      }
    }

    if (!holds) {
      continue;
    }

    packed.blocks.push(Math.floor(stripY / BLOCK_CELLS) * across + Math.floor(blockX / BLOCK_CELLS));

    const values = new Float32Array(width * height * 4);
    let end = 0;

    for (let r = 0; r < height; r += 1) {
      const start = ((blockX - region.x0) + (row + r) * regionWidth) * 4;

      if (asBytes) {
        for (let index = 0; index < width * 4; index += 1) {
          values[end] = source[start + index] / 255;
          end += 1;
        }
      } else {
        values.set(source.subarray(start, start + width * 4), end);
        end += width * 4;
      }
    }

    packed.chunks.push(values);
  }

  chunk.row += height;

  if (chunk.row >= chunkRows) {
    layer.nextY = chunkY + chunkRows;
    job.chunk = null;

    if (layer.nextY >= region.y1) {
      layer.textureIndex += 1;
      layer.nextY = region.y0;

      if (layer.textureIndex >= layer.source.target.textures.length) {
        finishDemotionLayer(job, chunk.name);
      }
    }
  }
}

/** Advances a demotion without waiting on the GPU; ready chunks are resumed on the next timer tick. */
export function stepGpuDemotion(job) {
  const { gl } = job.simulation;

  if (job.failed) {
    return true;
  }

  if (job.pending) {
    if (!job.fence || gl.getSyncParameter(job.fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
      return false;
    }

    takeDemotionChunk(job);
  }

  if (job.chunk) {
    const deadline = performance.now() + 2;

    do {
      processDemotionBlockRow(job);
    } while (job.chunk && performance.now() < deadline);

    return false;
  }

  while (job.index < job.names.length) {
    const name = job.names[job.index];
    const layer = job.layers[name];

    if (!layer.region || layer.textureIndex >= layer.source.target.textures.length) {
      finishDemotionLayer(job, name);
      continue;
    }

    if (layer.nextY >= layer.region.y1) {
      layer.textureIndex += 1;
      layer.nextY = layer.region.y0;
      continue;
    }

    issueDemotionChunk(job);
    return job.failed;
  }

  job.done = true;
  return true;
}

function makeTexture(gl, { blocks, values, chunks }, sheetWidth, sheetHeight) {
  const texture = createTexture(gl, sheetWidth, sheetHeight, gl.RGBA32F);
  let start = 0;

  for (let index = 0; index < blocks.length; index += 1) {
    const { x, y, width, height } = measureBlock(blocks[index], sheetWidth, sheetHeight);

    if (chunks) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RGBA, gl.FLOAT, chunks[index]);
    } else {
      const length = width * height * 4;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RGBA, gl.FLOAT, values.subarray(start, start + length));
      start += length;
    }
  }

  return texture;
}

export function takeInk(simulation) {
  const { width, height, page, clock, wetAreas, weakSpots, inkedPlaces, inkedTiles, markedMargin, hasCover, bentSheet, finish, drying } = simulation;
  const layers = {};

  for (const { name, targets, grid = simulation } of listLayers(simulation)) {
    layers[name] = readTextures(simulation.gl, targets[0], grid, activeRegion(simulation, grid));
  }

  const wholeSheet = { left: -page.width / 2, right: page.width / 2, bottom: -page.height / 2, top: page.height / 2 };

  return {
    width,
    height,
    page,
    clock,
    wetAreas,
    weakSpots,
    inkedPlaces,
    inkedRuns: inkedTiles.listRuns(wholeSheet, true),
    markedMargin,
    hasCover,
    bentGrid: bentSheet.isBent ? { width: bentSheet.width, height: bentSheet.height } : null,
    hasKeptFinish: finish.hasKept,
    hasKeptDrying: drying.hasKept,
    layers,
  };
}

export function putInkBack(simulation, ink) {
  const { gl } = simulation;

  simulation.clear();
  simulation.hasCover = ink.hasCover;
  simulation.finish.hasKept = ink.hasKeptFinish;
  simulation.drying.hasKept = ink.hasKeptDrying;

  if (ink.bentGrid) {
    simulation.bentSheet.makeRoom();
  }

  if (ink.hasCover) {
    simulation.cover.makeRoom();
  }

  if (ink.hasKeptFinish) {
    simulation.finish.kept.makeRoom();
  }

  if (ink.hasKeptDrying) {
    simulation.drying.kept.makeRoom();
  }

  for (const { name, targets, grid } of listLayers(simulation)) {
    const { width, height } = grid ? ink.bentGrid : ink;
    const textures = ink.layers[name].map((packed) => makeTexture(gl, packed, width, height));
    const exact = width === (grid?.width ?? simulation.width) && height === (grid?.height ?? simulation.height) && ink.page.width === simulation.page.width && ink.page.height === simulation.page.height;

    for (const target of targets) {
      simulation.copyTextures(textures, target, ink.page, grid, exact);
    }

    for (const texture of textures) {
      gl.deleteTexture(texture);
    }
  }

  simulation.bentSheet.changeAll();
  simulation.clock = ink.clock;
  simulation.wetAreas = ink.wetAreas;
  simulation.weakSpots = ink.weakSpots;
  simulation.inkedPlaces = ink.inkedPlaces;
  simulation.markedMargin = ink.markedMargin;
  simulation.wetTiles.fill(1);

  for (let index = 0; index < ink.inkedRuns.length; index += 4) {
    const [left, right, bottom, top] = ink.inkedRuns.slice(index, index + 4);

    // Ends just inside the last tile, so that the next one is not marked too.
    simulation.inkedTiles.mark({ left: left + 0.01, right: right - 0.01, bottom: bottom + 0.01, top: top - 0.01 });
  }
}

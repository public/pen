# WebGPU experimental fork: plan

Goal: keep the existing WebGL2 and SVG backends as the stable paths, and add a WebGPU backend that reduces
per-frame GPU work and CPU submission overhead, then spends the saved headroom on finer sheets and more
simulation steps (especially `ultra` / `finest`, high-DPI screens, and mobile GPUs).

## Translating shaders

The WebGPU backend reuses the simulation and renderer GLSL through a generated file,
`src/webgpu/shaders.js`. Do not edit it by hand. Every GLSL program the app builds is listed in
`src/webgpu/program-sources.js`; the translator runs glslang (WASM) to SPIR-V and Naga (WASM) to WGSL,
and writes `SHADERS` and `SHADER_HASHES` in a stable order.

Install the dev dependencies once (Node 20+):

    npm install

After changing any GLSL string or shader builder, run:

    npm run translate-shaders

That needs `@webgpu/glslang` 0.0.15 and `naga-wasm` 31.1.0, installed by `npm install` from
`devDependencies`; no system glslang or naga executable is needed. Commit the regenerated
`src/webgpu/shaders.js` in the same commit as the GLSL change. `test/webgpu-shaders.test.js` fails
with the missing program label if a translation is stale. Add any new shader pair to
`src/webgpu/program-sources.js` so both the translator and the test see it.

## Status

- Automatic takes WebGPU first, then WebGL2 on a graphics card, then SVG. On a Radeon WebGL2 still took about half the
time per frame (0.6 ms against 1.3 ms at high), so closing that gap is open work. Any
WebGPU startup failure falls back to WebGL2 on a fresh canvas (or SVG when WebGL2 is unavailable/software).
- While the shaders compile, the simulated highlighter draws the progress bar (`src/webgpu/highlighted-progress.js`).
  Its shaders are asked for first; the scene shader for inked paper takes longest.
- `src/webgpu/` has the WebGPU backend: context/command facade, compute solver (fused shape+step for desktop limits,
split shape/step for 4-storage-texture mobile limits, render-pass fallback), dirty-region mipmaps and scoped optics
redraws, reflected-room cubemap, lightning/scene lighting, model overlay, async snapshots/readback, save/export
and offscreen `FinerSheet`. WebGPU code is loaded only when WebGPU is chosen.
- Shader translation is reproducible with `npm run translate-shaders` (sources in
`src/webgpu/program-sources.js`). Shader/pipeline errors are tracked, compute failures fall back to render passes,
and uncaptured errors show one problem banner per page.
- Verified with Chrome 159 Vulkan WebGPU on the GTX 1060, Apple M5 and Pixel 8 Pro (about 60 fps most of the time
on the Pixel at automatic/low/medium). Fused/split/render-pass state checksums match exactly; WebGL/WebGPU paper
height output matches on WebGL readback (WebGL paper is bit-identical after the portable uniform-array change).
- Open review beads on the branch: `pen-gr0` (step shader texel reuse/unroll), `pen-5hf` (fused vs split benchmark
and cleanup), `pen-43b` (context node tests and fused shape guard), `pen-a2x` (timestampWrites/capped displays), `pen-hyz` (visual parity check), `pen-38h` (one compute
pass per frame and cached solver bind groups), `pen-8hr` (Blank vs Inked scene cost). Main-branch review beads
(`pen-3ph`, `pen-b9k`, SVG import/export and wet-tool beads) are tracked separately.

## 1. Baseline first

Before porting, add per-pass GPU timing to the WebGL path and record the same fixed drawing on the target
machines (RX 7900 XTX, Apple M5, Pixel 8 Pro, plus the GTX 1060 development machine):

- `shape` + `step` loop (2 passes × 2–10 steps over the wet area)
- stamps, dents, cover, felt-tip, drying/finish, optics
- `generateMipmap` on paper and optics textures
- final scene render (lighting, paper, room, tiles)
- CPU frame time: hand/camera stepping, uniform/state setup, history snapshots, readbacks

This tells us how much of the cost is the solver, the optics/renderer, or main-thread overhead, and gives a
before/after and visual-parity baseline.

## 2. Where WebGPU should help

### Biggest: tiled compute solver
The per-cell relaxation and flow passes are currently full-screen fragment shaders over the wet tiles, with
several large RGBA32F targets ping-ponged every step. In WebGPU:

- Compute shaders can stage a cell tile plus its halo in workgroup shared memory, compute shared edge fluxes
  once, and avoid repeated global reads of the state/dents/paper/shape textures.
- The shape relaxation and the flow step can be fused into one dispatch: each workgroup computes the new shape
  for its tile plus halo in shared memory, then immediately runs the flow step from it. That removes one pass,
  one texture ping-pong, and one dispatch per step.
- Only the wet bounding box is dispatched, with a wet-tile gate inside the shader (compute has no scissor).
- Multiple smaller outputs can be fused where dependencies allow (e.g. finish/drying/optics bookkeeping),
  and the number of bound textures/state changes per step drops with explicit bind groups and uniform buffers.

### Optics and mipmaps
`updateOptics` regenerates all mip levels of three or four RGBA16F textures with `generateMipmap` after ink
changes. WebGPU has no built-in `generateMipmap`, so this must be written explicitly; doing it as compute
downsample passes lets us regenerate only the dirty region/mip levels and fuse it with the optics pass where
possible. This may be a measurable win even though it is extra porting work.

### Scene renderer and browser/driver overhead
Port the large lighting/paper fragment shader and reflected-room cube map to a WebGPU render pipeline. The
fragment math is similar, so this is mostly about eliminating WebGL state/uniform overhead, using a single
command encoder per frame, and better native backends on some OS/driver combinations. It also enables keeping
the WebGPU device in a worker/OffscreenCanvas later, if main-thread UI cost becomes the limiter.

### History, snapshots and readbacks
Replace FBO tile-copy draw passes with `copyTextureToTexture` and move export/measure readbacks to async
staging buffers/mapAsync. This removes synchronous `readPixels` stalls and simplifies undo tile copies.

### Paper generation and previews
Paper height/slope generation and fibre tile creation can run as compute/render passes on first load or paper
change. This is mostly a startup/loading improvement and lower priority than the solver.

### Better quality, not only faster frames
On fast GPUs the current levels already hit 60 fps; WebGPU's payoff there is headroom: make `finest` (4096
cells across, 10 steps, 32 scatter taps) practical, or raise detail/steps/scatter taps at the same frame budget.
WebGPU timestamp queries (where available) can feed the adaptive quality controller more reliably than the
current WebGL timer-query extension; fall back to the existing frame-spacing logic otherwise.

## 3. Where it will not help much

- Hand/path generation, PenGPT worker, pen/camera/ink JS bookkeeping, UI/dom/control panel, scale ruler, graphs.
- SVG renderer/export/import and SVG compositor workers.
- Final scene fragment shading is still per-pixel work; expect modest renderer gains unless we also restructure
  lighting/scatter work.
- WebGPU adds adapter/device/pipeline creation time at startup (use async pipeline creation and warmup) and
  validation overhead if resources are not cached per frame.

## 4. Porting constraints to design around

- Keep WebGL2 + SVG as fallbacks. `navigator.gpu` is unavailable or incomplete in some browsers/devices.
- Audit formats on real adapters: RGBA32F storage/render support, half-float filtering, writable storage
  texture count per shader stage, and texture limits (4096-cell `finest` sheets are large). Request adapter
  limits where needed; if RGBA32F storage is not usable, split state into supported formats or buffers.
- WebGPU has no `generateMipmap`, scissor for compute, or synchronous canvas readback. Plan explicit mip
  passes, dispatch bounds/early-out, and async buffer mapping.
- WGSL uniformity rules require explicit `textureSampleLevel`/`textureLoad` in non-uniform control flow, and
  cube-map room sampling needs a careful port.
- Preserve the web-page overlay light/ink layer path and alpha canvas presentation.
- Maintain numerical/visual parity: same fixed seed/sheet/pen tests and `measureDye` conservation checks.

## 5. Milestones

1. **Scaffold**: `src/webgpu/` backend behind a renderer choice; device init, WGSL fullscreen/compute helpers,
   uniform/bind-group/pipeline caches, target/texture abstraction, format capability validation.
2. **Simulation**: port paper surface/strands, stamps/contact, dents, cover, wet tiles, shape/step solver,
   felt-tip, finish, drying, optics, mipmaps. Validate state readbacks and conservation against WebGL.
3. **Scene**: port the main lighting shader, reflected-room cube map, tile draws, layers, and web-page overlay;
   validate screenshots against WebGL.
4. **Playground integration**: renderer selection/auto fallback, history snapshots via copyTextureToTexture,
   save/export async readbacks, model overlay/previews, adaptive quality with timestamps.
5. **WebGPU-specific optimization**: tiled shared-memory solver + fused shape/step, fused optics/finish/drying
   where possible, dirty-rect mipmaps, buffer/pipeline reuse, then re-profile on all target devices.
6. **Tune quality levels** against the new timings and decide whether `finest` joins automatic quality.

## Update: fused compute solver

- Implemented `src/webgpu/fused-compute.js`: the shape relaxation and ink step now run in one WGSL compute
  dispatch per simulation step. Each workgroup fills an 18×18 shared shape tile (16×16 cell tile plus halo),
  synchronises, then runs the step against shared shape memory. Shared inputs are deduplicated so the shader
  stays within the common 16-sampler limit; outputs go to five write-only storage textures in group 2.
- `src/webgpu/context.js` intercepts the consecutive shape/step draws, dispatches the fused compute pass over
  the wet-tile workgroups with bounds/tiling uniforms and wet-tile early-out, and falls back to the original
  render passes when compute/storage limits are unavailable.
- Verified exact state parity between the compute and render paths at low quality, with the compute path
  measurably faster on the GTX 1060 (roughly 15–20% GPU time reduction in the ultra sketch test). CPU frame
  time also dropped with bind-group caching and batched mip generation.
- Still to do: deeper shared-memory staging of the step's neighbour reads, per-frame command batching/ring
  buffers, and the remaining parity items above.

## Update: per-frame batching and ring buffers

- All synchronous WebGPU work in a frame is now encoded into one command encoder and submitted from a
  microtask (or an explicit batch boundary). That covers simulation passes, compute dispatches, mipmaps,
  clear/copy batches, scene renders and the final canvas blit.
- Uniforms are written into a growing uniform arena and bound with dynamic offsets; vertex buffers use
  per-buffer ring slots so multiple updates in one task cannot overwrite earlier draws. Bind groups are
  cached across frames.
- Timestamp query resolve/copy commands are appended to the same frame encoder, with async mapping started
  after submission.
- Verified: compute/render state parity, all pen/paper/light presets, web overlay, history/undo restore, and
  135 tests. The canvas still flushes explicitly between the light and ink blits for the web-page overlay.

## Update: low-end / mobile fallback and accuracy

- Added split compute shaders (`buildSplitShapeCompute` / `buildSplitStepCompute`) that need only four storage
  textures per dispatch, so devices with `maxStorageTexturesPerShaderStage = 4` still run the solver as compute
  rather than falling back to render passes. The fused single-dispatch path remains on devices with five or more.
- WebGPU float attachment capability now checks `maxColorAttachmentBytesPerSample`: devices limited to 32 bytes
  use the existing RGBA16F simulation state fallback (matching WebGL2 on the same hardware) while the scene and
  compute still run.
- Accuracy check: fused compute, split compute and render-pass paths produce identical state checksums on the
  GTX 1060 at low quality (sum 2122.2227, weighted sum 19155.0404). RGBA16F fallback and forced storage-limit-4
  paths run without validation errors.

## Update: paper detail and model overlay parity

- Fixed the 7-argument WebGL2 `texSubImage2D(target, level, x, y, format, type, source)` overload used by
  `PaperStrands`, so washi fibre strand textures now upload instead of staying blank.
- Fixed WGSL uniform-array layout packing: uniform array elements are tightly strided (4 bytes for `f32`),
  not 16 bytes apart. `PaperSurface`'s `u_pileBands`/`u_topBands` now match WebGL's paper height and slope
  magnitudes (previously paper relief was ~100x too flat).
- Ported the model-overlay measure and colour shaders to WGSL, enabled `ModelOverlay` on WebGPU, cached
  WebGPU programs, and made canvas-drawn overlays composite over the scene. The Model view picker is populated
  and the diagnostic overlays render (numeric cell readout still pending async WebGPU readback).

## Update: dirty mipmap updates and CPU descriptor caching

- `generateMipmap` now supports dirty-rectangle updates for WebGPU 2D textures: only the mip texels affected by
  the changed ink area are recomputed (with load-existing passes and scissor rects) instead of rebuilding the
  whole mip chain each frame. Initial generation/full changes still rebuild all levels. Verified the dirty mip
  levels are bit-identical to a full regeneration.
- Uniform packing now reuses scratch buffers, binding plans (sorted entries and texture/sampler pairings) are
  cached, and fused/split compute pipeline lookup avoids rebuilding binding maps/signatures every dispatch.
- On the GTX 1060, ultra sketch GPU time dropped from ~4.6 ms to ~3.3 ms; high from ~2.8 ms to ~1.9 ms.

## Update: lower CPU and startup overhead

- Hidden pen workbench tabs no longer redraw motion graphs or write DOM readouts every frame; transport position is
  measured only while the workbench is open.
- Uniform merging mutates the existing pending set instead of spreading a new object each call; fused compute
  pipeline lookup is cached by program pair/format; compute params use a reusable scratch buffer.
- GTX 1060 frame CPU dropped to ~0.9 ms across low–ultra; startup now has one ~120 ms task instead of several
  hundred-millisecond layout/graph tasks (no slow WebGPU calls).

## Update: scoped full-sheet optics updates

- On WebGPU, full optics redraws (`area === null`, e.g. look/quality changes and startup with ink) now clip to the
  bounding box of inked tiles plus an 8-cell filter margin instead of processing the whole sheet. Dirty optics/mip
  updates still run per changed area.
- Verified the scissored full redraw produces an identical scene-picture hash to a full-sheet redraw.
- GTX 1060 ultra forced full redraw dropped from ~6.8 ms to ~2.7 ms GPU (optics ~4.6 → ~1.7 ms, mipmaps ~1.9 →
  ~0.75 ms).

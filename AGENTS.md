# For agents

Pen (Wet Ink) simulates pen, ink and paper in the browser. [README](README.md) says what it does and how the model works.

Issues are in Beads.

## Where things are

| Folder | What it holds |
|---|---|
| `src/simulation` | Ink, paper and pens: what happens on the sheet |
| `src/renderer` | Light, reflections and the picture; the SVG preview is in `src/renderer/svg` |
| `src/webgpu` | The same shaders, translated for WebGPU |
| `src/presets` | Plain values: parameters, pens, papers, quality levels |
| `src/hand` | Movement, handwriting and the example drawings |
| `src/sketches` | The sketches that come with Pen |
| `src/export` | SVG export and its reader, and files for plotters |
| `src/plotter` | The pen plotter and the sketch language |
| `src/playground` | The page: controls, saving and the frame loop |
| `tools` | The shader translator |
| `test` | Tests that need no browser; [its notes](test/README.md) |
| `visual-tests` | Scripts that capture and measure pictures, to compare by eye and number |

What may import what is under [Code layout](README.md#code-layout).

## The interface

UI here is built on ma, in `vendor/ma/`: before you build or change a screen read its `docs/how-to/build-a-screen.md`, and before you show it review it with its design review skill, `skills/ma-design-review/SKILL.md`.

## Running it

```bash
python3 -m http.server 4747   # then open http://localhost:4747
node --test                   # the tests
```

## What to check after a change

WebGPU is pen's main renderer: "Automatic" takes it first. A change to the look, speed or quality is built, judged and shown on WebGPU first, and WebGL2 then has to match it. A check on a graphics card runs WebGPU first.

- **A shader:** translate it again for WebGPU with `npm install`, then `npm run translate-shaders`. A new shader also has to be listed in `src/webgpu/program-sources.js`.
- **Anything drawn:** look at both renderers, WebGPU and WebGL.
- **Anything on the sheet:** undo, redo, and saving and reopening give back exactly the same picture.
- **A new layer:** add it to undo and saving (`src/simulation/ink-snapshot.js`), to `src/playground/rehearse-pens.js` and to `src/simulation/sheet-recording.js`. Commit `463adc5` shows every place for wax.

## Limits that bite

WebGL 2 only promises 16 textures per shader. The screen shader (`src/renderer/scene-renderer.js`) uses 16 of 16, the ink step (`src/simulation/ink-simulation.js`) 15 of 16.

## Keep

- [Decisions to keep](docs/dry-media-notes.md#decisions-to-keep), in the notes on pencils, crayons, Smudge and the Eraser.
- Reference photos stay out of the repository.

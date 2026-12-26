# The SVG export

**Download SVG** in the playground's Export dialog downloads the drawing on the sheet as one `.svg` file. It holds the picture, a CSS writing animation and the samples the pen made, so a reader can put the drawing back into a performance without the renderer.

The file is written by `exportPenSvg` and read by `readPenSvg` in [`src/export/pen-svg.js`](../src/export/pen-svg.js). Both are pure functions over a performance, so they also run in Node. [`src/playground/svg-export.js`](../src/playground/svg-export.js) puts a playground's drawing into that shape, and [`src/playground/saving.js`](../src/playground/saving.js) hands the file over from the Export dialog.

## The picture

- The root is an SVG with `viewBox="0 0 width height"` in millimetres and `width`/`height` in `mm`.
- `<rect id="paper">` fills the sheet with the paper colour.
- A `translate(width / 2 height / 2) scale(1 -1)` group turns the performance's millimetres (y upwards) into SVG coordinates (y downwards).
- Each pen-down run is one `<path>`, unless its tool leaves no line to see (a pen run dry, the embossing tool): that run has only its trace. A file the page saves leaves wet tools (water, blowing, the eraser, smudge) out altogether. The path's `d` is the union of the nib's footprints along the stroke, simplified with Ramer–Douglas–Peucker to within 0.015 mm. Its `id` is `s1`, `s2`, ….
- Strokes are grouped in one `<g>` per pen and ink, with `id="ink-<medium>-<colour>"` (for example `ink-fountain-pen-1d429c`) and the ink as `fill`. The strokes of a pen and ink share a group whatever their other settings.
- Highlighter groups have `mix-blend-mode: multiply` and `fill-opacity: .55`, so they show what they cross.

The export is a likeness, not a simulation: it keeps the swept shape and colour of each stroke but has no texture, pooling, feathering or wet film.

## The writing animation

The `<style>` element gives every stroke in the picture a `<mask>` whose content is the stroke's centreline drawn with a wide round stroke, wide enough to cover the outline. The mask's reveal is a stroke dash:

- The base rule sets `stroke-dasharray` to the centreline's length and no offset, so with no animation, with `prefers-reduced-motion: reduce`, or in a viewer that ignores CSS, the whole stroke is visible and the finished drawing shows.
- `.pen-reveal-sN` applies `animation: reveal-sN <duration>s linear <start>s both`. `both` keeps the line hidden during its delay.
- `@keyframes reveal-sN` goes from `stroke-dashoffset: length` (hidden) to `0` (drawn). Its intermediate stops are at the sample times, with the offset set from the distance the pen had covered by then. The pen therefore hurries and lingers as it did, rather than revealing at a constant speed.
- The keyframes also take the mask's `opacity` from `0` at the first frame to `1` a hair later (0.01% into the animation). The reveal's round line cap draws a dot for a dash of zero length, which is exactly what a stroke waiting at `stroke-dashoffset: length` is, so without the opacity the ink showed through at the stroke's starting point before the pen got there. With `both`, the mask's first frame holds through the delay, so the stroke is empty until it starts; the dash then grows from that point as before. The finished stroke is opaque with its whole dash, and the base rule sets no opacity, so the drawing without animation is unchanged.
- A stroke whose centreline is shorter than the wide reveal stroke — a dot, a tick, a tiny highlighter touch — cannot be hidden by a dash. It animates `opacity` instead: `0` until its start, then `1`, so it waits for the pen too. Its base rule has no dash array, so it still shows without animation.
- `@media (prefers-reduced-motion: reduce)` switches the animation off with `animation: none !important`.

## The metadata

`<metadata>` holds one `<pen:drawing>` in the namespace `xmlns:pen="https://github.com/public/pen/ns/1"`. The prefix is declared on the root `<svg>`.

Traces are stored at **125 samples a second**, a quarter of the performance's 500. At 125 Hz the hand's 8 Hz tremor has 15.6 samples in each cycle, and the 19 Hz drift in `createTremor` has 6.6; at 100 Hz those fall to 12.5 and 5.3. The pen's own path is smoother than either, so 125 keeps the motion and its tremor with margin while cutting the trace text to a quarter. A reader that wants 500 Hz interpolates between them.

```xml
<metadata>
  <pen:drawing version="1" width="132" height="95" rate="125">
    <pen:paper preset="Cream office" colour="#f5f0e3"/>
    <pen:tool id="ink-fountain-pen-1d429c" medium="fountain-pen" ink="#1d429c"
              pen="fountain-pen" nibWidth="0.6" stub="0" nibAngle="40" flex="0.5" .../>
    <pen:trace id="s1" tool="ink-fountain-pen-1d429c" ink="#1d429c"
               start="0.312" rate="125">0,0,128,0;100,0,25,0;100,0,-51,0</pen:trace>
  </pen:drawing>
</metadata>
```

| Element | Attributes | Meaning |
|---|---|---|
| `pen:drawing` | `version`, `width`, `height`, `rate` | The export format, the sheet in mm, and the trace sample rate (125 a second) |
| `pen:paper` | `preset`, `colour` | The nearest paper preset and the colour actually used |
| `pen:tool` | `id`, `medium`, `ink`, and settings | One pen, ink and set of settings: `nibWidth`, `stub`, `nibAngle`, `flex`, `flow`, `highlightWidth`, and the other settings in `TOOL_SETTING_KEYS` |
| `pen:trace` | `id`, `tool`, `ink`, `start`, `rate` | One stroke. `tool` names its `pen:tool`; `id` matches its `<path>`, if it has one; `start` is when its pen landed, in seconds; `rate` is 125 |

There is one `pen:tool` for each set of settings that was drawn with, so changing the nib width or the flow and drawing on makes another. The first of a pen and ink has the id of their group in the picture, such as `ink-fountain-pen-1d429c`, and later ones add `-2`, `-3`, …. A trace names its tool by id; nothing should be read from the id itself.

A `pen:trace`'s text is its touching samples, four integers a sample and no time column:

- `x` and `y` in hundredths of a millimetre,
- `pressure` in 1/255,
- `turn` in tenths of a degree.

Each sample is the difference from the sample before it, in those units. Samples are separated by `;` and the four differences by `,`. The first sample is therefore a difference from zero, and the time of sample *n* is `start + n / rate`. The last sample is the performance's last touching sample even when it falls between 125 Hz times, so the final interval can be up to one sample shorter. For example `0,0,128,0;100,0,25,0;100,0,-51,0` is three samples: at the start, 1 mm further on at a little more pressure, then 1 mm further again as the pressure falls.

## Reading it back

```js
import { readPenSvg } from "wet-ink/export/pen-svg.js";

const drawing = readPenSvg(svgText);

drawing.paper;   // { preset: "Cream office", colour: "#f5f0e3" }
drawing.width;   // 132
drawing.strokes; // [{ id, tool, ink, start, rate, samples: { x, y, pressure, turn } }, ...]
```

Opening a file in the playground cuts every wait between traces, and before the first, to 8 seconds, and refuses a drawing that is still longer than 2 hours.

Each trace comes back at 125 Hz, not the 500 Hz performance it was exported from. To replay it at 500 Hz, interpolate a position between neighbouring samples; the trace's `start` and `rate` give the time of each sample.

`readPenSvg` is a small XML reader for this format, not a general XML parser: it reads the `<pen:*>` metadata and leaves the picture alone. Decoded values are within half a unit of the original sample (0.005 mm, 1/510 pressure, 0.05°).

To write a file:

```js
import { describePaper, exportPenSvg, strokesFromPerformance } from "wet-ink/export/pen-svg.js";

const svg = exportPenSvg({
  strokes: strokesFromPerformance(performance, settings),
  page: { width: 132, height: 95 },
  paper: describePaper(settings),
});
```

The playground adds its own pointer-drawn strokes with `strokeFromSegments` while they are not yet part of a planned performance.

## Not in the file yet

The intent behind a drawing — the text that was written or the paths an example was drawn from — is not exported. The file keeps what the pen did, not the words or source picture it came from.

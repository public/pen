# Tests

The pure parts of the SVG preview run under Node's own test runner, with no packages and no browser:

```bash
node --test
```

`svg-renderer.test.js` covers the adapter (millimetres to CSS pixels, nib widths and flex, highlighter bands, ink and paper colours, the time each pen stroke starts), the per-stroke reveal in a fake canvas, the wet multiply preserving the frame's opacity, reuse of reveal canvases, the live recorder, light ink's deterministic picture, the full grain and rim in a picture made while the pen is still writing, the settled layer and one-picture-per-frame budget, pending pictures finishing after frames stop, panning baked strokes without rebuilding (and clipped strokes staying in the frame), and the choice between WebGL and SVG.

`svg-playground.test.js` steps the playground's per-frame ink in SVG mode with no simulation, renderer, frame timer or WebGL context, and draws real frames on a fake page. It also covers the loop restarting once the SVG ink has settled, the backing store staying at full device pixels while the pen writes and the view moves, the WebGL simulation branch, and the frame-time measurement that only exists with WebGL.

What still needs a browser to check:

- That an SVG data URL decodes and draws in the kept canvas, and that its filters (grain, edge, rim, halo, wet ink) look as they did in ma.
- That the SVG scene's asynchronous warm picture does not flicker while writing, panning or zooming.
- That the fallback takes over with no WebGL2 (for example with hardware acceleration switched off) and with a software renderer, and that the page then draws and responds to drawing instead of showing a problem.
- That the hidden model, saving, opening and light controls leave the SVG preview usable, and that switching `Draw with` reloads into the other backend.
- That highlighter bands multiply over text on a web page.

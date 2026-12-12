# Tests

The parts that do not need a browser run under Node's own test runner, with no packages and no browser:

```bash
node --test
```

`settings-link.test.js` covers what a reload and a shared link do with the renderer: a chosen renderer is saved into the address before the reload, a link that names one still chooses it, and a link without one leaves the viewer's own choice alone.

`svg-renderer.test.js` covers the adapter (millimetres to CSS pixels, nib widths and flex, highlighter bands, ink and paper colours, the time each pen stroke starts), the per-stroke reveal in a fake canvas, the wet multiply preserving the frame's opacity, reuse of reveal canvases, the live recorder, light ink's deterministic picture, the full grain and rim in a picture made while the pen is still writing, the settled layer and one-picture-per-frame budget, pending pictures finishing after frames stop, panning baked strokes without rebuilding (and clipped strokes staying in the frame), and the choice between WebGL and SVG.

`svg-playground.test.js` steps the playground's per-frame ink in SVG mode with no simulation, renderer, frame timer or WebGL context, and draws real frames on a fake page. It also covers the loop restarting once the SVG ink has settled, the backing store staying at full device pixels while the pen writes and the view moves, the WebGL simulation branch, and the frame-time measurement that only exists with WebGL.

`pen-svg.test.js` covers the SVG export and its reader: a drawing round-trips within the rounding, the metadata is a delta text that beats plain numbers, the base SVG fills every stroke without hiding any, reduced motion switches the reveal off, and the keyframe stops slow down where the pen did.

`save-dialog.test.js` reads `index.html` for the Save dialog's SVG download, its notes and the absence of an export button in the transport, then drives the dialog with a fake panel: the SVG renderer is offered only the SVG download, with notes that mention neither the picture nor Keep drawing, the WebGL dialog keeps both, and a playground with no ink simulation still exports and reads back.

`svg-worker.test.js` covers the compositor's message protocol with fake canvases and workers: choosing the worker only when the canvas and browser APIs allow it, transferring the canvas once and pictures once, frame acknowledgements, bakes and the settled layer, a zoom's stand-in, and the page's own path when `transferControlToOffscreen` is missing.

What still needs a browser to check:

- That an SVG data URL decodes and draws in the kept canvas, and that its filters (grain, edge, rim, halo, wet ink) look as they did in ma.
- That the SVG scene's asynchronous warm picture does not flicker while writing, panning or zooming, and that the compositor worker's canvas looks identical to the page's own canvas.
- That the fallback takes over with no WebGL2 (for example with hardware acceleration switched off) and with a software renderer, and that the page then draws and responds to drawing instead of showing a problem. The compositor's fallback with no OffscreenCanvas or `transferControlToOffscreen` needs the same browser check.
- That the hidden model, saving, opening and light controls leave the SVG preview usable, and that switching `Draw with` reloads into the other backend.
- That highlighter bands multiply over text on a web page.

# Tests

The pure parts of the SVG preview run under Node's own test runner, with no packages and no browser:

```bash
node --test
```

`svg-renderer.test.js` covers the adapter (millimetres to CSS pixels, nib widths and flex, highlighter bands, ink and paper colours, the time each pen stroke starts), the per-stroke reveal in a fake canvas, the live recorder, light ink's deterministic picture, and the choice between WebGL and SVG.

What still needs a browser to check:

- That an SVG data URL decodes and draws in the kept canvas, and that its filters (grain, edge, rim, halo, wet ink) look as they did in ma.
- That the SVG scene's asynchronous warm picture does not flicker while writing, panning or zooming.
- That the fallback takes over with no WebGL2 (for example with hardware acceleration switched off) and with a software renderer.
- That highlighter bands multiply over text on a web page, and that switching `Draw with` reloads into the other backend.

# Tests

The parts that do not need a browser run under Node's own test runner, with no packages and no browser:

```bash
node --test
```

`settings-link.test.js` covers what a reload and a shared link do with the renderer: a chosen renderer is saved into the address before the reload, a link that names one still chooses it, and a link without one leaves the viewer's own choice alone.

`svg-renderer.test.js` covers the adapter (millimetres to CSS pixels, nib widths and flex, highlighter bands, ink and paper colours, the time each pen stroke starts), the per-stroke reveal in a fake canvas, the wet multiply preserving the frame's opacity, reuse of reveal canvases, the live recorder, light ink's deterministic picture, the full grain and rim in a picture made while the pen is still writing, the settled layer and one-picture-per-frame budget, pending pictures finishing after frames stop, panning baked strokes without rebuilding (and clipped strokes staying in the frame), and the choice between WebGL and SVG.

`svg-playground.test.js` steps the playground's per-frame ink in SVG mode with no simulation, renderer, frame timer or WebGL context, and draws real frames on a fake page. It also covers the loop restarting once the SVG ink has settled, the backing store staying at full device pixels while the pen writes and the view moves, the WebGL simulation branch, and the frame-time measurement that only exists with WebGL. A drawing taken by the SVG page has its performance, settings and pointer lines but no ink or recording, and opens again on the SVG page; a WebGL-kept drawing opens there from its performance rather than the ink.

`pen-svg.test.js` covers the SVG export and its reader: a drawing round-trips within the rounding, the metadata is a delta text that beats plain numbers, the base SVG fills every stroke without hiding any, reduced motion switches the reveal off, and the keyframe stops slow down where the pen did.

`playground-markup.test.js` reads the page and its stylesheet for the interface's move onto ma: that `index.html` links `vendor/ma/ma.css` before pen's own stylesheet, that no font CDN or `@font-face` comes from pen, that every id the playground's scripts look up is still in the page, that the Save form still has its `quality`, `size` and `paper` fields, that the chrome is built from ma's parts and both dialogs are ma sheets, that the panel's headline takes a fixed step (`--ma-r5`) on two baselines rather than the page display step that overflows the panel, and that pen's old palette and font stack are gone.

`playground-transport.test.js` reads the page for the compact transport the review asked for: the paper's edge holds only play, Write/Examples/Yours, Save and More; those choices are ma filter chips with `aria-pressed` in one group ruled off from the action buttons, so an action and a choice read apart; play is the one filled primary, and the chips are a control tall too. Everything else (New sheet, Open, speed, Repeat, Copy link, Calligraphy, Page, Zoom, Follow, Model view and the graphs) is in the Playback and view `ma-sheet`, speed is a row of filter chips, the model view select has no cap that would cut its words, and the pen and paper tiles keep one line with the whole name in their title. It also checks that `style.css` has no more than 30 raw lengths.

`save-dialog.test.js` reads `index.html` for the Save dialog's SVG download, its notes and the absence of an export button in the transport, then drives the dialog with a fake panel: both renderers offer the picture, the SVG and Keep drawing, the SVG renderer says Quality does not apply instead of offering it, the Quality note tells each renderer's truth, and a playground with no ink simulation still exports and reads back.

`svg-picture.test.js` covers the picture of a drawing with the SVG renderer: its marks are made at the picture's own pixels (four times the width for a picture four times as wide, not a screen scaled up), the paper is the sheet's or absent for a transparent picture, a stroke the pen has not reached is left out (and one still being written is drawn as far as it has got), and a canvas becomes a PNG blob.

`replay-performance.test.js` covers running a drawing kept without ink on the simulation again: the sheet starts clean with its paper, the pen's strokes are stamped, the clock moves on in frame-sized steps for the whole performance (or only up to the moment it was kept at), and the recording is complete afterwards.

`follow-camera.test.js` steps the follow camera at 60 Hz through the playground's default sentence and planned example drawings at zooms 3.4 and 9. It measures how long the pen is outside the central 70% of the view, and the camera's largest speed and acceleration in screen fractions, against the old pull-towards-the-tip camera. It also covers changing the zoom while following, reduced motion keeping the pen in view, and old settings or links that still name Page, Close or Macro.

`svg-worker.test.js` covers the compositor's message protocol with fake canvases and workers: choosing the worker only when the canvas and browser APIs allow it, transferring the canvas once and pictures once, frame acknowledgements, bakes and the settled layer, a zoom's stand-in, and the page's own path when `transferControlToOffscreen` is missing.

What still needs a browser to check:

- That an SVG data URL decodes and draws in the kept canvas, and that its filters (grain, edge, rim, halo, wet ink) look as they did in ma.
- That the SVG scene's asynchronous warm picture does not flicker while writing, panning or zooming, and that the compositor worker's canvas looks identical to the page's own canvas.
- That the fallback takes over with no WebGL2 (for example with hardware acceleration switched off) and with a software renderer, and that the page then draws and responds to drawing instead of showing a problem. The compositor's fallback with no OffscreenCanvas or `transferControlToOffscreen` needs the same browser check.
- That the hidden model and light controls leave the SVG preview usable, and that switching `Draw with` reloads into the other backend.
- That the SVG renderer's picture decodes and looks like the sheet at the size asked for, that Keep drawing's preview of its canvas (which the compositor worker owns) is made, and that a saved drawing opens on either backend.
- That highlighter bands multiply over text on a web page.
- That the compact transport leaves the drawing more than half of a phone screen, at 390 px and at the narrowest phone the playground supports, and that the Playback and view sheet opens, scrolls, and closes with Escape and its own Close.
- That the pens and papers keep one line at the panel's width, with a long name cut by an ellipsis and its full words in the browser's own title tooltip.
- That following a long page and a busy example looks smooth in a browser: the pen stays comfortably in view at each zoom, new lines arrive without a visible jump, and reduced motion only moves the view in steps.

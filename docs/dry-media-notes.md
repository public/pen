# Pencils, crayons, Smudge and the Eraser: notes and future direction

As of 26 December 2026, commit `d006e34` on `main`. File paths are relative to the `pen` repository.

## Where it stands

| Tool | What it leaves | Where it is |
| --- | --- | --- |
| Pencil | Graphite, 4H to 6B | Rail |
| Coloured pencil | Clear wax, fine grain, any colour | Under Pencil |
| Eraser | Lifts graphite, thins wax, leaves ink alone | Under Pencil |
| Crayon | Artist's (opaque) or school (clearer) wax, any colour | Rail |
| Smudge | Moves ink, graphite and wax | Rail |

All of them have undo, saving and Sketch support, and draw in both WebGPU and WebGL. The SVG renderer draws pencils and crayons as plain lines in their colour, without grain.

## How it works

### Layers

Ink soaks into the paper. Graphite and wax lie on it, in sparse layers of their own (`SheetLayer`) that take up no real memory until they are used.

The screen shader puts them together in a fixed order: paper, ink, graphite, then wax. It does not know which was drawn first, except through these marks:

- Graphite and wax each store how much of them a pen has since written over.
- A pencil that goes over wax also leaves a thin grey film in the wax, or the wax would hide its line.

### Graphite (`pencil.js`, `graphite.js`)

- Each cell stores the share of the paper covered, not a picture of the flakes. The flakes are placed when the sheet is drawn, on the highest bumps first, so they stay sharp at any zoom.
- Pressure works as force over area: a narrower tip reaches deeper into the paper.
- Smudge and water turn flakes into a finer dust, which also gets into the hollows.
- The hardness of the leads comes from measurements of BIC pencils. How dark each grade draws was fitted to photos of swatches.

### Wax (`crayon.js`, `coloured-pencil.js`, `wax.js`, `wax-film.js`)

- Each cell stores the light the wax sends back, the share of light it blocks, and its thickness in microns.
- Colours are layered with Kubelka–Munk theory. This is why school crayon mixes and artist's crayon hides, with the same code for both.
- The tip rides over bumps up to a certain width: 2.1 mm for a crayon, 0.3 mm for a coloured pencil. That one number makes most of the difference between coarse and fine grain.
- Wax keeps out most ink, and does not stick to wet paper.
- The cells are coarser than the screen close up, so the screen shader cuts the film's edges again for each pixel, moved in and out by the paper's finest bumps. Only the picture changes, not the stored wax. `visual-tests/wax-edges.mjs` checks both.

The kinds of wax differ only in these numbers:

| Number | Meaning | Artist's | School | Coloured pencil |
| --- | --- | --- | --- | --- |
| `yields` | How far it gives way to pressure | 2.75 | 2.3 | 2 |
| `leaves` | Wax left per mm of sliding | 11 | 7 | 12 |
| `fullest` | Thickest film, in microns | 11 | 8 | 4.5 |
| `hides` | How strongly it scatters light | 0.42 | 0.12 | 0.24 |
| `edge` | How gradually its touch ends beside a hollow | 0.16 | 0.18 | 0.7 |
| `ridesOver` | Widest bump it rides over, in mm | 2.1 | 2.1 | 0.3 |
| `pushedIn` | Share pushed into the hollows | 0.003 | 0.003 | 0.04 |

### Smudge (`fingertip.js`)

A small picture of the finger's skin moves with the stroke. It picks up what comes loose, gets dirty, and leaves some of it further on. What was on the paper stays in place and gets paler; nothing is pushed along like paint. The finger is clean at the start of each stroke, so undo and replays always give the same result.

### Eraser (`graphite.js`, `wax.js`)

It lifts from the peaks first, and pressing harder reaches the hollows. Graphite leaves a faint ghost. Wax comes off about five times more slowly, and thin wax slower still, so it leaves a stain.

## Decisions to keep

- The Eraser has no button of its own on the rail. Coloured pencils follow the same rule.
- The water brush stays as it is on ink.
- Smudge and the Eraser keep their present strength on ink and graphite.
- Previews show how the tool really draws. No pen icons.
- The reference photos are for comparison only and stay out of the repository.

## Known weak spots

**Looks**

1. Going over light crayon again darkens it, but fills the gaps less than real wax seems to.
2. The hardest pencil leads look too speckled.
3. Wax strengths, and how fast it smears and erases, were set by eye. None of it is measured.

**Behaviour**

4. Wax does not shield what is under it. Smudging or erasing over crayon also works on the ink or graphite below.
5. The water brush does nothing to wax.
6. The tilt of the pen is ignored, so there is no shading with the side of a lead.
7. Smudge takes all wax at one rate, because a cell does not store which kind it holds.

**Speed**

8. WebGL pauses once for about 0.1 to 0.3 s after the first strokes. It did so before there were crayons.

**Not tried**

9. A real pressure pen, and a real plotter.
10. The pen windows of the Sketch editor for pencil, eraser, crayon and coloured pencil have not been clicked through.
11. Phones, with these new layers in use.

**Writing**

12. The model section of the README covers ink only. It has nothing on graphite or wax, and the pencil hardness study cited in `pencil.js` is not in its references. Some of its figures show older looks. A comment in `wax.js` says graphite comes off eight times as fast as wax; it is about five times.

## A limit to plan around

WebGL 2 only promises 16 textures per shader, and two shaders are at or near that:

| Shader | Textures used |
| --- | --- |
| Screen (`scene-renderer.js`) | **16 of 16** |
| Ink step (`ink-simulation.js`) | 15 of 16 |

Nothing that needs another texture on screen can be added until some are freed. Two ways to do it:

- **Combine first.** Mix ink, graphite and wax into one or two textures in a pass of their own, as `updateOptics` does for ink. Graphite is the hard part, because its flakes are placed at the zoom you are looking at.
- **Pack tighter.** Put values that need little precision, such as "written over", together in one texture.

## Future direction

In the order I would do them.

### 1. Make wax shield what is under it

Fixes weak spot 4, the one most likely to look wrong in normal use. Smudge and the Eraser would work less on ink and graphite where the wax is thick. The smear and rubbing shaders have textures to spare. Without wax on the sheet, nothing should change.

### 2. Fill the grain with repeated strokes

Fixes weak spot 1. Let each pass press existing wax sideways into the hollows. Compare with the 1×, 2× and 4× swatches on the test sheet. Real swatches of one, two and four passes would settle how much.

### 3. Tilt

Pens that report tilt could shade with the side of the lead: a wide, light, grainy band. It would help pencil, coloured pencil and crayon alike. It needs a longer footprint and less pressure on each bit of paper, and it needs a real pen to test with. Recordings and replays would have to store the tilt.

### 4. Markers

Alcohol markers are closer to the felt tip than to wax: see-through ink that soaks in quickly, with darker overlaps where a stroke has already dried. Much of this may be possible with the present ink and new settings. Try that before writing a new model.

### 5. Water on wax

- **Water-soluble crayons and pencils:** water turns the wax into a wash. This would be a third kind of crayon and a second kind of coloured pencil.
- **Wax resist:** paint runs off the wax and settles in the gaps. Ink does this already; the water brush could too.

The wash is the bigger job, because wax would have to become dye in the ink layer.

### 6. Chalk, pastel and charcoal

Dry powder, so probably nearer to graphite dust than to wax, but in colour and opaque. The dust layer now stores amounts and no colour, so this needs more texture space. Free some slots first.

### 7. Measure instead of guessing

A scan of swatches at known forces would replace most of the numbers set by eye. Useful to have, on one kind of paper:

- each tool at three forces, weighed on a kitchen scale
- one, two and four passes
- two colours over each other, both ways round
- one smudge and one rub with an eraser

### 8. Write it up

Add graphite and wax to the model section of the README, cite the pencil hardness study, and take new figures.

## Checking changes

- Run the unit tests in `test/`. There are 336.
- After any change to a shader, translate it again for WebGPU. A new shader also has to be listed in `src/webgpu/program-sources.js`.
- A new layer has to be added to undo and saving (`ink-snapshot.js`), to `rehearse-pens.js` and to `sheet-recording.js`. Commit `463adc5` shows every place for wax.
- Look at both renderers. Undo, redo, and saving and reopening should give back exactly the same picture.
- Compare with the test sheets in `pictures/`, beside the repository: `crayon-and-coloured-pencil-sheet.png`, `crayons-in-the-app.png` and `coloured-pencils-smudge-eraser.png`.

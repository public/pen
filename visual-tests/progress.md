# Pen playground: progress so far

Goal: real-time ink on paper that could pass for a macro photograph taken from directly above. WebGL2, no dependencies, Apple M5 Pro. The ink also has to sit over a live web page.

## How each round worked
1. Capture fixed setups (same text, seed, light and zoom each time).
2. A fresh Fable agent scores them, names five problems, then reads the code and suggests values. It has no memory of earlier rounds and does not run anything.
3. Claude Opus applies most of the suggestions, looks at the result, tones down what looks worse, and recaptures.

No reference photographs have been used at any point, by the judge or for tuning. Parameters are set by eye or from the judge's estimates.

## Scores (single judge per round, out of 10)
| Shot | r0 | r1 | r2 |
|---|---|---|---|
| 1 royal blue wet, light 46° | 4 | 6 | 5 |
| 2 royal blue, light 76° | 3 | 3.5 | 3 |
| 3 burgundy stub wet | 4 | 5 | 5 |
| 4 teal with red sheen, dry | 3 | 3 | 3 |
| 5 backlit laid paper | 4 | 4.5 | 5 |
| 6 backlit notepad | 4.5 | 4 | 4 |
| 7 rough paper, light 12°, dry | 5 | 4.5 | 4 |
| 8 rough paper, light 12°, wet | 2.5 | 4 | 3 |
| Average of these eight | 3.75 | 4.31 | 4.00 |
| 9 yellow highlighter | | | 3 |
| 10 pink highlighter | | | 4 |
| 11 dry pen, dents only | | | 7 |

r4, the current version, has no absolute scores from this process. Its blind comparison with r0 is at the end of this file.

## Changelog
**Before r0:** ink simulation (film, soaked, fixed dye; coffee ring; feathering; dye conserved to about 1e-6), GGX reflections, light scatter for dye, relief shadows, backlight.

**r0 to r1:** dye lit as paper under the liquid, with only reflections following the film; lower film dome; ink edges follow bumps; many faint backlit fibres instead of a few dark hairs; sheen broken up with noise, then smoothed after it looked like camouflage.

**r1 to r2:** fluorescent highlighter; compressible paper (grooves, crushed grain, less absorption); two-layer output for web pages; longer curved fibres; lens falloff and grain; sharper laid lines; less cloud and more fibre when backlit; weaker, patchier sheen; flatter film. The fibres first looked like scratched plaster and were toned down.

**r2 to r4:** half the light returns without spreading, which removed a halo; fibre directions broken up; paper grain warped with two more octaves; softer relief shadows; relief kept under thin wet ink; film flat in the middle and steep only at the edge; drying front follows the grain; more cloud and less fibre when backlit; smoother sheen; wobblier, less blown-out highlighter; gloss setting; light scatter that softens grain and grooves, farthest in red.

## Signs of going round in circles
- Backlit paper: one review asked for less cloud and more fibre, the next for the reverse.
- Sheen: reviews asked for finer grain, then coarser; weaker, then stronger. It has scored 3 every time.
- Wet film roughness for thin film: 0.22 suggested, rejected because it looked grey, then 0.2 suggested again.
- Scores moved by about 1 point either way on shots that had changed little, so some of the movement is judge noise.

## Structure and limits
- Ink grid cells are about 0.064 mm on High (A6 width / 2304 on the settings scale). At the macro zooms one cell covers several screen pixels, and detail below a cell is procedural noise added in the shader.
- Paper is a height field from value noise and drawn fibre segments, not measured or simulated.
- Letterforms are single-stroke skeletons with human-like speed and pressure. Every shot shows this handwriting.
- RGB, not spectral. The room is a vertical gradient plus one light.
- Frame times at 2224x1558 (median ms, paper / over a web page): high 3.3 / 6.5, ultra 4.1 / 7.3. A 60 fps frame allows 16.7, so there is a lot of unused budget.

## Where things are
- Images: rounds/r0, rounds/r1 (early) and rounds/r11 (the r1 set that was scored), rounds/r22 (the r2 set that was scored), rounds/r4 (current)
- Code: rounds/src-r0, src-r1, src-r2, src-r4 (current)

## Blind comparison, r0 against r4
| Shot | r0 | r4 | Preferred | Sure |
|---|---|---|---|---|
| 1 | 6 | 4.5 | r0 | medium-high |
| 2 | 4.5 | 3.5 | r0 | low-medium |
| 3 | 5.5 | 4 | r0 | medium |
| 4 | 4.5 | 5 | r4 | low |
| 5 | 4 | 6 | r4 | medium-high |
| 6 | 4.5 | 4 | r0 | low |
| 7 | 6 | 4.5 | r0 | medium |
| 8 | 5 | 4 | r0 | low-medium |
| Average | 5.00 | 4.44 | r0 6, r4 2 | |

The judge's reasons, by version, can be matched with the images. Remaining problems it named: wet ink looks like a raised solid; paper is visibly procedural at one scale, with no specks, stray fibres or uneven tone; ink edges and density are too uniform.

## Blind A/B by the user (7 Dec): r80 (with noise) against r81 (fibre pattern, grain and edge cut back to r0)
r81 preferred 5, r80 1 (rough glancing dry), can't tell 2 (burgundy stub wet, reading size). Repeats consistent 1 of 2
(royal blue overhead: r81, then can't tell). Switched src to r81. Source before the switch: rounds/src-r80.

## Blind A/B by the user (7 Dec): before (r81) against trapped light (r91)
Trapped light preferred 7, before 1 (royal blue overhead), can't tell 0. It won both reading-size shots (plain and web page).
Repeats consistent 1 of 2: royal blue overhead went to trapped light the second time, so the one vote against isn't firm.
Merged into main.

## Blind A/B by the user (7 Dec): before (r91) against new shine (r104)
3 each, can't tell 0, repeats consistent 2 of 2. New shine won at normal light height (royal blue, burgundy, reading size).
The old one won with the light at 76, 18 and 12 degrees. Not merged. r107 flattens thin films, removes dark squiggles
reflected from the room photo's walls and steepens the very edge. Next test: edge-shine-2, r91 against r107.

## Blind A/B by the user (7 Dec): before (r91) against new shine (r107)
New shine 4, before 2, repeats consistent 2 of 2. The old one won royal blue overhead (twice) and royal blue low light.
Not merged: the user pointed out that a wet loop ends in a raised blob where it meets the k's stem. In r109 the rounding
follows the outline of all the damp ink together, so strokes join. Dry ink is left out, so wet ink over it keeps its edge.
The user also finds the flow and surface tension slightly wrong. Next test: edge-shine-3, r91 against r109, in 60 fps films.

## Blind A/B by the user (7 Dec): before (r91) against new shine (r109), 60 fps films
New shine 5, before 1, can't tell 0. Repeats consistent 1 of 2: the vote for the old one (overlap in low light) went to the
new shine the second time. Merged into main. Next: ink flow and surface tension, against the Parker Blue pictures.

## Blind A/B by the user (7 Dec): before (r109) against new flow (r116), 60 fps films
3 each, can't tell 0, repeats consistent 2 of 2 (overhead and teal, both for the old one). New flow won the overlap in normal
and low light, and burgundy. The old one won the overlap with the light overhead, teal on rough paper and reading size. Not merged.
All three losses showed a pale, soft rim, because surface tension carried dye inwards. r118 rounds the film over 0.035 mm instead of
0.12, which brings back crisp edges. Next test: ink-flow-2, r109 against r118.

## Blind A/B by the user (7 Dec): before (r109) against new flow (r118), 60 fps films
New flow 4, before 2, can't tell 0, repeats consistent 2 of 2 (overlap and burgundy, both for the new flow). Reading size went to the new
flow this time. The old one won the overlap with the light overhead and teal on rough paper, as it did against r116. Merged into main.
Both losses showed while the ink dried: cut-out borders on teal, murky wrinkled patches under the overhead light. r119 only softens the
change from wet to dry (film 0.01 to 0.14, as in r109, instead of 0.005 to 0.06). Next test: drying-edges, r118 against r119.

## Blind A/B by the user (7 Dec): sharp drying (r118) against soft drying (r119), 60 fps films
Soft drying 5, sharp 1 (overlap in low light), can't tell 0. Repeats consistent 2 of 2 (teal and overhead, both soft). Merged into main.
Next: sheen at the strength Arney measured, about 11% red, 5% green and 5% blue.

## Sheen trials (7 Dec)
r120 used Arney's inkjet values: the sheen nearly vanished at reading size. Swatches of real teal pen inks are far stronger and redder, about
24% red, 3% green and 8% blue without the ink under them. r122 uses those, with a slightly more crimson hue (#e02874).
Next test: sheen-strength, r119 against r122, teal only, dry ink under a moving light. Royal blue and violet hardly change, so they are left out.

## Blind A/B by the user (7 Dec): old sheen (r119) against sheen matched to pen inks (r122), films with a moving light
Inconclusive. All five votes went to the film on the left, so both repeats flipped (0 of 2 consistent) and the 2 to 1 count means nothing.
Not merged. The colour match to the swatches still stands. Next: the sheen's shape (pen-24), a much more visible difference.

## r125: the film settles to one shape (branch film-arc, not judged yet)
Liquid runs from where the film stands above its settled shape to where it stands below, and carries the dye. The separate ring rule is
gone. `edgeDarkening` is now extra drying at the edge, per mm of outline. Dye in the middle of a 0.45 mm line, Low to Ultra: 1.28 to 1.22
on default paper, 1.22 to 1.23 on smooth, against 0.97 to 1.45 and 0.96 to 1.68 in r119. With `edgeDarkening` 0 and absorbency 0.4 it is
1.45 to 1.50 across most of the line. Frame time and dye conservation unchanged. With the old settings the rim is too strong, so smooth paper
still shows a pale stripe. Wet ink also runs further into damp crossings, and wide burgundy strokes dry slightly blotchy. Next: fit it
like r119 and compare scores.

## r126: gentler levelling (branch film-arc, not judged yet)
0.045 mm2/s instead of 0.25. Extra dye on a line crossed after half a second, 0.8 mm away: 37% in r125, 2% now. Middle of a 0.45 mm
line, Low to Ultra: 1.42 to 1.41 on default paper, 1.39 to 1.59 on smooth. The smooth one misses the 5% aim. Slowing thin films with depth
cubed was tried and dropped: edges froze first, ink heaped in the middle and the levels disagreed again. Blotches in wide strokes were left
alone: on cream and copy paper the scans are more uneven inside the ink than our fits. Measured with measure-strokes.js.

## Blind A/B by the user (7 Dec): old film (r119) against new film (r126), both fitted to the scans, 60 fps films
New film 4, old film 2, can't tell 0. Repeats consistent 2 of 2, with the sides swapped. The new film won cream and smooth white, close and at
reading size. The old one won copy paper, close, at reading size and in the repeat: the new film's edges are too soft there. Merged into main
as r127, with ink drawing back switched off. r127 matches r126 to 1 level in 255 with the fitted settings. The ready-made looks keep their old
settings. Teal shows more red sheen along its edges. Next: rougher edges on copy paper.

## r128: ragged edges (`wicking`, off by default)
The outline where the nib leaves ink now follows the paper's fine fibres, and close up the edge is cut along the same fibres.

- **Target:** edge wobble in the Mountain of Ink scans, up to 58 inks per paper, writing only (`measure-library.py`). Adding real paper noise to a
  smooth render moves fine wobble by only 0.1 to 0.3 µm, so the wobble is ink, not the scanner.
- **Settings alone can't do it:** absorbency and feathering reach the real range on copy paper only with the fit score going from 3.7 to about 7.

| Paper | `wicking` mm | Fine wobble µm: before, after, real (10% to 90%) | Medium µm: before, after, real | Fit score before, after |
|---|---|---|---|---|
| Copy | 0.11 | 1.2, 6.2, 5.2 to 7.1 | 4.1, 9.4, 9.2 to 11.8 | 3.7, 2.8 |
| Cream (Rhodia) | 0.08 | 1.4, 4.8, 4.2 to 5.3 | 4.6, 8.1, 8.4 to 10.1 | 9.4, 10.3 |
| Smooth white (Tomoe River) | 0.04 | 1.3, about 3.1, 2.8 to 3.8 | 4.3, about 6.2, 6.9 to 8.9 | 4.6, about 4.7 |

Total dye agrees within 2.2% from Low to Ultra. Round noise of the same strength measured as well but looked like knobs close up.
Not done: medium wobble is still a little low on cream and smooth white, and the same strength is used for wet and dry strokes.
Blind test `ragged-edges`: smooth against ragged, a different ink colour on each paper.

## Blind A/B by the user (7 Dec): smooth against ragged edges (r128), 60 fps films
Ragged 6, smooth 0, can't tell 0. Repeats consistent 2 of 2. But the films filled the pane, at several times real size, and Alex found
edges tuned to paper fibres hard to judge that way. From now on:

- Every film and handwriting picture has a millimetre ruler drawn into it. Pictures that are measured against scans do not.
- `captureHandwriting` takes ordinary writing at life size (100 microns per pixel, as on Alex's monitor) and at twice that, shown pixel for pixel.

Next test: `ragged-edges-real-size`, the same two versions at those sizes. It decides whether ragged edges become the default.

## Blind A/B by the user (7 Dec): smooth against ragged edges at life size and double, stills
Ragged 6, smooth 0, can't tell 0. Repeats consistent 2 of 2. Ragged edges are on by default from r129.

## r129: ragged edges in every look
Default 0.08 mm, the two smooth papers 0.04, none for the dry pen. Cheap notepad was already as rough as copy paper from feathering, so it now has
feathering 0.4 (was 0.5) with 0.06. The shift was stretched along broad nibs, which made the burgundy stub fuzzy: fixed. The judged
settings measure the same as before. Looks other than Cheap notepad were checked by eye only.

## Ink follows the hand (first version, off by default)
New sliders: Feed speed, Ink from pressure, Press on downstrokes. Measurements are in `references/photo-targets.md`.
Blind test `hand-pressure`: the fitted settings against the same with `feedSpeed` 8, `pressureFlow` 1, `downstrokes` 0.8 and `strength` 0.87, which keeps
median darkness within 7%. Life size and double, a different ink on each paper. Looks keep their old values, but their downstroke pressure now builds up over 0.1 s.
Not checked yet: quality levels, frame rate, and mouse drawing, which has no downstroke pressure.

## Blind A/B by the user (7 Dec): today's ink against ink that follows the hand, stills at life size and double
Ink follows the hand 6, today 0, can't tell 0. Repeats consistent 2 of 2.

## r130: ink follows the hand, in every look
Defaults: feed speed 8, ink from pressure 1, press on downstrokes 0.8, ink flow 0.2 (was 0.55), strength 0.95. Each look's flow, and some strengths, were
lowered so that total dye on the page stays within 2% of r129. A mouse or finger now presses on downstrokes too; a stylus keeps its own pressure.

- Dye in one line agrees within 0.5% from Low to Ultra (1.7% with the old settings). Frame time is unchanged: median 5.3 ms against 5.4.
- Looks were checked by eye and for total dye, not in a blind test.
- Fits made before r130 do not set `pressureFlow` or `downstrokes`, so they now render with the new hand. To repeat an old result, set them to 0 and 0.16, or fit again.

## Ink draws back as it dries (after r130, waiting for a blind vote)
New slider "Draws back", on by default at 10°. Pressing now builds up over 0.05 s (was 0.1), pressing hard adds half as much ink as before, and flex is 0.5 (was 0.4).
Measurements are in `references/photo-targets.md`. Blind test `drawn-back`: r130 against this, life size and double, a different ink on each paper.

- Frame time is unchanged: median 5.6 ms for both. A plain line leaves the same dye at every quality level; High and Ultra writing look alike, Low was not checked by eye.
- Total dye in each look was within 4% of r130, 6% for the flex nib. Measured just before the last two small changes to weak spots and the bulge limit.
- Crossing a line that is still wet adds only 7 to 17% dye (`measureCrossing`). Not compared with real crossings yet.

## Blind A/B by the user (7 Dec): our letters against PenGPT's, as plain lines
PenGPT 6, ours 0, can't tell 0. Repeats consistent 2 of 2, with the sides swapped. It won every passage at life size and double.

Blind test `letters-pengpt`, made by `compare-letters.py`. Three passages, each in a different PenGPT hand, at life size and double. Both sides use our pen
movement, with the same text, letter height, slant, word gaps and line weight, so only shapes and joins differ. The hands were picked by eye from 300
for being joined up, readable and about as wide as ours. Each passage was written once with PenGPT's default settings. The two styles are easy to tell
apart, so this shows which Alex prefers, not whether either passes as real.

## Blind A/B by the user (7 Dec): r130 against ink that draws back, stills at life size and double
Ink draws back 5, r130 1, can't tell 0. Repeats consistent 1 of 2. Counting repeats, it won 4 of 4 at double size and 2 of 4 at life size
(lost cream once, and smooth white split), so the gain is clear up close and not shown at life size. Kept on by default, as r131.

## A hand that aims at curves (first version, off by default)
New slider "Looseness". At 0 the pen runs exactly along the curve, as before: the track is identical for text and the sprig, 3 seeds each. Above 0 each stroke
aims at the next bend and misses a little (`src/hand/aimed-strokes.js`). It works on any curve.

- Errors were set from about 2,900 circles and 3,600 level lines in Google's Quick, Draw! data (CC BY 4.0), drawn in a hurry with a mouse, trackpad or finger.
  At looseness 1, medians for circle stretch, overrun, gap at the join, and line bow are near people's. Our circles are about half as lumpy. Not compared with real pens.
- The first version's spiral crossed itself, so strokes now keep clear of a line running beside them: 0 of 40 spirals cross at each of 0.5, 0.8, 1 and 1.5.
- A path can set `mayStray` in mm, for marks that must stay clear of text. With 0.6, the worst of 100 underlines strayed 0.48 mm. The test does not use it.
- Highlighter sweeps ignore looseness. Planning about 200 letters takes 51 ms, against 16. At looseness 1, before the spiral fix, one "e" collapsed.

Blind test `loose-curves`, made by `compare-shapes.py`: the exact curve against looseness 0.8, as plain lines. Six single marks at double size, two marked-up
paragraphs at life size. Seeds were fixed before any picture was seen, and kept after the spiral fix, which also changed the ring and squiggle slightly.

## Blind A/B by the user (7 Dec): curves drawn exactly against curves aimed at by hand, as plain lines
Aimed by hand 8, on the curve 0, can't tell 0. Repeats consistent 2 of 2, with the sides swapped. It won every mark, at double size and on both life-size pages.
The exact curves are easy to spot, so this shows that looseness 0.8 beats none, not that it passes as real or that 0.8 is the best amount. Letters were not tested.

## Ink colour changes with thickness (after r131, off by default)
New sliders "Colour change" and "Thick ink leans to". Coloured looks have the lean of a similar real ink; black ones have none. Measurements are in `references/photo-targets.md`.
Blind test `colour-change`: one dye against this, life size and double. Oscar's Copper on cream, Serenity Blue on smooth white, Blue-Black on copy paper.

- The colour pass takes about 1.1 ms for the whole sheet at High with or without it. Dye on the page is identical, since only its colour changes.
- All looks, the four quality levels and the web page layer were checked by eye. The highlighters look the same as before.
- The sheet has one set of ink settings, so changing the ink colour also shifts ink already on the page a little.

## Blind A/B by the user (7 Dec): one dye against colour that changes with thickness, stills at life size and double
One dye 5, colour change 1, can't tell 0. Repeats consistent 1 of 2. Alex said afterwards that they had no preference. Counting repeats, one dye won 3 of 5 at double size and 3 of 3 at life size.
So it is closer to scans but not visibly better, and it is now off by default. "Colour change" was rescaled afterwards: 1 is what was tested, and 0 turns off the lean too.

## Thin dark rims (r132)
Dye now spreads through wet ink at a realistic rate, so a thin dark rim forms as the line dries. Measurements are in `references/photo-targets.md`.
Blind test `dark-rims`: `new-film-1-ragged` with the old dye spread and stain, against `rims-1`. Both the rim and the crisper edge differ; paper grain was matched to within 9%.

- The looks barely change: their edges were already crisp, and "Dark edges" stood in for the rim. It was turned down in each, and is now called "Extra dark edges". Total dye is within 0.3%.
- True rim on smooth white: -0.08 at Medium, +0.15 at High, +0.17 at Ultra. Low has too few pixels to measure.
- Only settings changed, not the shaders, so frame time was not measured again.
- Found on the way: a test setting without a default stays on for later captures. `dyeDiffusion` now has one.

## Blind A/B by the user (7 Dec): r131 against thin dark rims, stills at life size and double
Thin dark rims 4, r131 1, can't tell 1. Repeats consistent 2 of 2, with the sides swapped. Counting repeats, it won 4 of 4 at double size and 2 of 4 at life size
(lost copy paper, could not tell on smooth white). Crisper edges and the rim were tested together, so this does not show which one helped. Kept on by default, as r132.

## Paper built from measurements: bumps, uneven tone and weight
Drawn fibres with bumps scaled to measured office paper, soft patches matched to scans, and new sliders for weight and pressing. What is measured, guessed
and missing is in `references/paper-smoothness.md`. Also fixes the diagonal line across rough paper where the light passed 45 degrees.

## Blind A/B by the user (7 Dec): old paper against the new, stills at life size and double
New paper 7, old 0, can't tell 0. Repeats consistent 2 of 2, with the sides swapped. It won on cream, smooth white and copy paper at both sizes, and in low light.
The old side already had the diagonal line fixed. Both sides had the ink from before thin dark rims (r132). The new paper is easy to spot, so this shows
which Alex prefers, not whether it passes as real. Web pages were not in the test, as their background shows no paper. Kept on by default, as r133.

**Judged against the scans again (`r133`):** five judges picked out ours every time, 80 to 90% sure on writing and 65 to 85% on bare paper. The pale stripe and blue halo from `r119` went unmentioned. What is left is mostly ink: soft edges, even tone, crossings, one hue. The missing vertical paper streaks were mostly our light direction. Details in `references/photo-targets.md`.

## Ribbon sheen (branch `sheen-ribbons`)
Noise no longer decides where sheen forms. Only the thickest dried ink shines, averaged over 0.09 mm, so it runs along outlines and in pools. Sheen colour and strength are unchanged.
Blind test `sheen-ribbons`: main (003f18c) against this, teal only. Five stills with a ruler at life size and double, a web page, a close-up, and two films with the light moving.

| High | Sheen share of ink, before | After | Speckle, before | After |
|---|---|---|---|---|
| Writing | 21% | 11% | 0.40 | 0.29 |
| 3 mm nib | 39% | 14% | 0.41 | 0.34 |

Real teal and green brush lettering: share 4% (2 to 15%), speckle 0.21 (0.19 to 0.26).

- Still off: ribbons are about 0.25 mm wide, against about 0.5 mm in scans, and the ink beside them is too dark. Scans also show lines inside dried pools; ours has only soft patches there.
- Where sheen starts and is complete (0.6 and 0.85 of the dye in a normal line) was chosen from our own dye maps, not measured.
- Wide strokes give 14 to 19% at every quality level. Small writing goes from 10% on Ultra to 17% on Low.
- Royal blue and violet change in under 1% of their ink, burgundy not visibly. Fully wet ink is identical. Frames were no slower than main.
- Found on the way: scan-size captures on Low fail with "Nothing was drawn", because the view follows the parked pen and Low's smaller canvas misses the writing. Main does it too.

## Blind A/B by the user (7 Dec): patchy sheen against ribbons, teal stills and films
Ribbons 6, patchy 3, can't tell 0. Repeats consistent 1 of 2. Ribbons won the close-up, both wide-nib stills at double size, both films with the light moving and the web page.
They lost ordinary handwriting at life size and double, and the 1.2 mm nib at life size. The life-size handwriting repeat went the other way.
In those three the amount of red is nearly the same on both sides, so there is little to tell them apart. This shows a gain close up and with wide nibs, and none in small still writing.

Ribbon sheen is kept on by default, as r134.

## Lighter teal (branch `teal`)
The teal look's ink colour went from #007583 to #00aabf. Nothing else changed. Real numbers come from `measure-teal.py`: pen writing on Rhodia, away from sheen.
Blind test `lighter-teal`: r134 against this. The nine ribbon sheen shots, with one line of text reworded for both, and wet ink in low light.

| Pen writing, red/green/blue % | Ours before | Ours now | Five closest inks | All 20 sheening teals |
|---|---|---|---|---|
| Dark | 3/5/6 | 3/12/20 | 2/10/20 | 1/15/13 |
| Middle | 3/6/8 | 3/18/27 | 6/17/27 | 2/21/21 |
| Pale | 6/13/16 | 6/28/39 | 19/32/40 | 11/41/38 |

- The five are strongly sheening blue-teals, picked by hand as closest to our look: Bisperas, Old Man and the Sea, Bluish Green, Marine Green and Ku-jaku.
- The sheen adds the same red as before, but on lighter ink it looks mauve: 21/9/17 with a 3 mm nib. Bisperas lettering is 23/10/17, the usual sheening teal 16/6/10.
- Measured sheen share fell from 15% to 1% in writing and from 14% to 3% with a 3 mm nib. That is the detector: it only counts places where red is no longer the darkest colour.
  Real inks are read the same way: 0% is usual in writing for these teals, and 2.5% in brush lettering.
- Still off: our palest ink lets back too little red. The look's button now shows a brighter colour than the ink dries to.

## Blind A/B by the user (7 Dec): dark teal against lighter teal, stills and films
Lighter teal 10, dark teal 0, can't tell 0. Repeats consistent 2 of 2, with the sides swapped. It won at life size, double size and close up, on the web page, in both films and when wet.
The two are easy to tell apart, so this shows which Alex finds more real, not whether it passes as real. Only the teal look changed. Kept on by default, as r135.

## Faster drawing (7 December)

Drawing the picture took over 80% of a frame, spread evenly over the shader, so no single effect was worth cutting. Two changes, with the picture kept the same:

- **Tiles:** the sheet is split into 2 mm tiles (`src/simulation/inked-tiles.js`). Tiles that no ink or tinted light can reach use a shorter shader, or nothing at all over a web page.
- **Only what changed:** while the camera, light and settings stay the same, only the part with wet ink is drawn again. The last picture of each layer is kept, about 24 MB each at High.

Milliseconds on an M5 Pro, canvas 2335x2570 (Medium 1537x1692, Ultra 2538x2794), from `measure-speed.js`:

| | Writing, before | Writing, after | Moving camera or light, before | After |
|---|---|---|---|---|
| High, whole page | 3.98 | 1.41 | 3.34 | 1.73 |
| High, zoom 4 | 3.98 | 1.21 | 3.32 | 1.48 |
| High, zoom 4, after 18 s of writing | 4.67 | 2.94 | 3.49 | 2.25 |
| High, over a web page | 7.52 | 2.33 | 7.01 | 2.03 |
| Medium, zoom 4 | 1.98 | 0.83 | 1.58 | 1.22 |
| Ultra, zoom 4 | 5.68 | 1.76 | 4.54 | 1.77 |

"Writing" is a whole frame, ink included. "Moving" is only the picture, so add about 0.7 for the ink.

**Same picture:** `compare-renderers.js` compares 21 pictures of 18 views, built up frame by frame, with the old renderer. Under 0.5% of pixels differ, nearly all by 1 level of 255. At most 16 pixels in a picture differ by more, by up to 5. Lines drawn by hand also match, to within 1 level.

**Next:** the wet area is one rectangle round all wet ink, so it grows with the writing. Ink that dries more slowly will make it larger.

## Ink bench (7 December)

`visual-tests/ink-bench/run.js` runs the ink by itself in headless Chromium, on the GPU. Only the case, the look and the settings passed in decide the result: there are no saved settings, window or live animation. It measures a drop and a straight line from the stored ink, and makes films and stills of those and of handwriting. `--source` runs another version. Usage is at the top of the file.

- **Repeatable:** two runs give the same numbers and the same film, byte for byte.
- **Dye is kept:** it drifts by less than 4 parts in a million while drying.
- **Time step:** 2 or 4 times as many steps change the dye and the line's shape by less than 1%. Drying times are only read every 0.25 s.
- **Grid: not settled.** See the next section. The first version of the bench drew one drop and a level line, whose edge met the cells differently on every grid, so it overstated the line's part.
- **Frame rate:** a resting pen leaves 4% more dye at 120 frames a second than at 30. A moving one differs by 0.6%.

Films have one frame of ink to each picture, at an even 60 a second, however long drawing takes.

## Slower drying with clear wet patches (branch `drying`)

What changed and the measurements are in `references/photo-targets.md`, "How our ink dries". `capture-drying.js` films and times a drying word; `capture-dried.js` makes the pictures for measuring rims and borders.

**Speed is unchanged.** High, zoom 4, milliseconds for a whole frame, two readings each, versions taken in turn:

| Written for | Before (fb64c67) | After |
|---|---|---|
| 6 s | 1.42, 1.77 | 1.53, 1.40 |
| 30 s | 4.83, 5.50 | 5.33, 5.19 |

**Blind test `drying` (7 Dec): lost, 1 to 6. Not merged.** The old drying won every film except royal blue under overhead light, and that vote went the other way on the repeat. Alex: "new drying has weird noise and ringing to it".

- **Noise:** each pixel's paper height decides alone whether it is wet, so the border breaks into camouflage-like specks. Under overhead light every speck also glints.
- **Ringing, probably:** burgundy dries in nested bands along the stroke: dark wet middle, brown sheen, pink edge. The black bead and line at the top of the "w" are still there too.
- **Not separated:** the test changed the wet look and the pace together. It also lost at reading size and on the web page, where the specks hardly show, so the slower pace may be disliked by itself. Test the two apart next time.
- **Idea, not tried:** surface tension stops real liquid following every small bump, so compare the liquid with paper height smoothed over a wider area.

## Rollerball, gel and highlighter (branch `other-pens`)
First rough versions, for Alex to try. No blind test yet. What real samples show is in `references/ball-pens-and-highlighters.md`.
- **Rollerball and gel:** one even width. Less of the ink arrives as liquid: 60% for rollerball, 20% for gel. These shares are guesses.
- **Gel hides what is under it**, so white shows on navy paper and on dark parts of a web page. Where gel has been is stored apart from the dye. Working it out from the dye made gel see-through under highlighter.
- **Highlighter:** paler yellow and pink, closer to real ones, over rollerball writing.
- Checked: the royal blue capture is identical to the one taken when this work started. Gel under highlighter holds at all four quality levels. Redraw times were too noisy to show a small change; at Ultra gel took 4.5 ms and royal blue 4.6 ms.
- **Dark dots along gel and rollerball lines, found by Alex and fixed.** There was one per frame, where the ball touched the same paper in two frames. Only the liquid part of the ink was counted as filling the film, so the second touch added too much. It was worst with gel, where 20% is liquid.
  Both pens now leave more ink, so blue rollerball is darker. The fountain pen is all liquid and did not change. To check a new pen, draw it at 60 and 120 frames a second with opacity at 0: opaque ink hides most of the dots.
- **Colours matched again after the dots were fixed.** Blue rollerball had dried far too dark, at 3/3/14% of the paper. Its ink went from #1b2f9a to #5f86d8, and gel blue from #2146a6 to #1b368f. Both are now inside the range of real ones. Gel pink already was.
  The rollerball's button shows a paler blue than the ink dries to.
- **With the faster drawing:** on the rebased branch, gel and rollerball built up frame by frame match a full redraw, on paper and over a web page: at most 2 pixels differ, by 1 level. `compare-renderers.js` now covers them.
  Against main, royal blue is identical and teal differs in 7 of 319,200 pixels, by 1 level. A frame of writing at High, zoom 4, took 1.5 ms with gel and 1.65 with rollerball. Royal blue took 1.7 here and 1.4 to 1.6 on main.

## Dents pressed like creases (7 December, `pen-81`)

**Blind test `dents`: lost, 1 to 6, but merged.** Alex then said he may not be a good judge of dents and was happy to go by Fable. Fable, also judging blind, picked the new dents in all five dry sets (60 to 75% sure) and could not choose in the two inked ones. It ranked the new ones first, then the old ones with only the grain kept, then the old ones. Neither had a photo of a real pen dent to compare with.
`visual-tests/capture-dents.js` draws the same strokes every time.

Alex said the dents look bad, but the new ones look worse to him. The new version kept the paper's grain inside the groove, made the groove narrower and deepest in the middle, varied its depth and took away most of the darker tint.

- The old one won dry strokes close up and at double size, handwriting in low and middle light, and inked strokes close up and at double size. The new one won only dry strokes at life size.
- Of the two repeats, inked strokes at double size went the same way and inked strokes close up did not.
- All the changes were tested together, so this does not show which one was worse.
- The shape was copied from stylus lines on Bruegel's old rough paper. That may be the wrong model for a pen on smooth modern paper.

## Ink on other quality levels (7 December)

Low, Medium and Ultra gave different ink from High, on which the looks were chosen. Paper grain and time steps were not the cause. The film's settled shape came down to nothing half a cell outside the line, so the edge moved with the grid:

- **Resting pen:** liquid is pushed inwards from the edge, harder the closer the shape there is to nothing, and the pen refills the edge. With that flow off while the pen touches, a drop holds the same dye on every grid to 1%. With it on, the dye kept growing as cells shrank.
- **Rim:** the same error, and dye blurring by half a cell as it is carried, weakened rims on coarse grids.

Both distances are now fixed at High's cell size on every grid. Difference from High in %, before and after:

| | Low | Medium | Ultra |
|---|---|---|---|
| Royal blue, dye in a drop | -6.8, now -5.6 | -6.5, now -5.0 | +5.6, now +2.8 |
| Royal blue, rim | -13.7, now -8.5 | -4.8, now -1.1 | -0.2, now -2.3 |
| Teal, dye in a drop | -8.3, now -7.1 | -5.0, now -3.6 | +3.8, now +1.6 |
| Teal, rim | -14.2, now -8.2 | -4.4, now -1.6 | +2.8, now +1.3 |
| Iron gall, dye in a drop | -6.6, now -5.5 | -7.0, now -5.2 | +7.4, now +4.2 |
| Iron gall, rim | -15.6, now -7.1 | -2.2, now +4.6 | +1.6, now -3.0 |

The cheap notepad was within 4% and hardly changes. With cells twice as fine as High's, a drop in royal blue is 5% from High, where it was 16%.

High itself is the same: at most 377 of 5 million colour values in a picture differ by more than 2 levels. The ink step on High takes 0.83 ms, from 0.81. Dye drifts by up to 7 parts in 100,000 while drying, from under 1.

**By eye the gain is small.** In teal writing at zoom 4, the average difference from High goes from 8.2 to 7.3 levels on Low, 5.6 to 5.1 on Medium and 4.5 to 4.3 on Ultra. What is left is mostly the thin red sheen along edges, which is narrower than Low's and Medium's cells.

The bench's rim only means something for round nibs.

**Rollerball and gel**, checked after they were merged: on High their pictures stay within 2 levels of the ones before. A drop's dye on Ultra goes from 4 to 6% above High to 2 to 3% above. The rest was within 9% of High and moves by less than 2 points. The bench now draws with each look's own pen.

## Calm wet patches, at the old pace (branch `drying-look`)

A second try after `drying` lost. Only the wet look changes; drying speed, settings and dry ink do not. Branched from f1bcea4.

- **Noise:** the paper height that decides what is wet is now averaged over about 0.5 mm, as surface tension would. The fine bumps count as one fixed height. The liquid's own surface follows bumps averaged over 0.13 mm, so thin wet ink no longer glitters like leather under overhead light. Main has that glitter too.
- **Ringing, as far as stills show:** ink dried from the edges in, which left strips parallel to the outline. Wetness now uses the film averaged over half a nib's width, so a line dries along its length. Too narrow an average brings back a capsule-shaped wet middle in burgundy.
- **Half-wet spots** are shaded once as wet and once as dry, then mixed. This was meant to remove the outline but hardly changed it.
- **Tried:** height averaged over 0.03 to 0.26 mm gives specks, then round spots.
- **Same pace, nearly:** halfway through drying it runs up to about 0.3 s behind main. Dry pictures match main to within 3 levels of 255.
- **Speed:** High, zoom 4, after 6 and 30 s of writing: 1.35 and 4.58 ms a frame, against 1.31 and 4.28 for main. One reading each.
- **Not done:** the slower pace, and the black bead that came with it. Test the pace on whichever look wins.

**Blind test `drying-look` (7 Dec): lost, 0 to 6, and both repeats agreed. Not merged.**

**Decision by Alex: keep the old drying, look and pace.** Soft patches while drying are not a fault to fix.

A likely reason, measured in the films afterwards: spots went from wet to dry too suddenly. The middle half of the change took 0.10 to 0.13 s at reading size, against 0.30 s before, and 0.08 s close up, against 0.28 s. Stills do not show this, so judge drying in motion. The slower pace was never tested by itself.

## One sheet for both sides (branch `paper-light`)

Light from behind used to be noise of its own with a fixed orange tint. It looked like stained parchment.

- **Pulp:** the near half of the sheet is the pile of fibres that already makes its bumps. The far half is the same tile turned by 19 degrees, which also hides the tile's repeat. Faint clumps that never repeat lie over both.
- **Colour and weight:** Kubelka and Munk's light through a sheet, with absorption from the paper's colour. Nothing is tinted by hand.
- **Ink from behind** is about as dark as from the front once it has soaked a fifth of the way in, and paler if it lies on top. Edges stay sharp, because light crosses the ink last.
- **Contrast by patch size** (0.1-0.2, 0.2-0.4, 0.4-0.8, 0.8-1.6 mm): 2.0, 1.6, 1.2, 0.9%, from 1.3, 1.6, 2.1, 2.3. A backlit letter from 1898 has about 10, 6, 4, 2.6, but its contrast looks boosted and it has scanner noise, so only the trend counts.
- **Front:** its faint patches now come from the same fibres. Total contrast 1.12%, from 1.21.
- **Speed:** no slower. Close up 1.1 ms a picture, from 1.4. One reading each.
- **Guesses:** how deep ink soaks in (8 to 30% of the sheet), how thin laid lines are, how much pulp clumps.

**Blind test `paper-light` (7 Dec): won, 8 to 0, and both repeats agreed. Merged.**

## Light spreads as far as in a simulated sheet (branch `light-spread`)

Light from the front now comes back out 0.04 mm away on average, for all of it. Before, half of it travelled 0.025 mm and the rest none. A simulated 80 g/m² sheet gives 0.039 mm and the same exponential shape. Scattering strength is a typical figure, not measured. The notepad keeps its old average, 0.055 mm.

Pictures differ by 0.3 to 1.1 levels of 255 on average, and 2.5 close up in low light. No slower. **Merged without a blind test, with Alex's agreement, because it hardly shows.**

## What lies under the sheet (branch `under-sheet`)

Paper passes about a fifth of the light, so what is under it should show. Nothing changes unless a setting is switched on.

- **Another sheet's edge: dropped.** Alex took it for a rendering fault. Nothing in the picture says what the line is. Blind test `under-sheet` was stopped, so it has no result.
- **Dark desk:** kept. Its speckle was too sharp: light that comes back from under the sheet has crossed it twice, so pulp is now averaged over 0.24 mm.
- **Writing on the back:** mirrored, blurred over 0.24 mm, and stronger on thin or absorbent paper. Drawn once as plain lines, not simulated ink.
- **Guesses:** the desk's colour and how deep ink soaks in.

Blind test `back-of-page` was stopped: one page had writing on its back and the other did not, so it was not blind. Alex also found the writing too strong.

**Opacity:** datasheets give 80 g/m² office paper 90 to 94%. With an assumed scattering of 0.05 m²/g, our white papers had only 84 to 89%. Scattering is now solved from the paper's colour so that an 80 g/m² sheet has 93%. Held up to the light, the writing is as strong as before, since all the light then comes through the back.

Blind test `show-through` has writing on the back in both pictures and compares only the strength.

**Result:** the fainter writing (datasheet opacity) won 5 to 1, and both repeats agreed. The one loss was teal at reading size, where Alex chose the stronger writing both times. The test says which strength looks more real, not whether a page should have writing on its back.

**Taken out again:** Alex wants neither writing on the back nor a desk. The page is a sheet on a stack of similar sheets. The paper's colour is already that of a stack, so the source is back to what it was before the merge. The datasheet opacity went too: from the front, a stack looks the same whatever its sheets' opacity.

**Light spread on a stack** (`simulate-light-in-stack.py`, office white with 93% opacity): 93% of the light only visits the top sheet and comes out 0.034 mm away on average. The other 7% comes back from lower sheets, 0.21 mm away. Together that is 0.046 mm. Beside a black line 0.5 mm wide, the light lost 0.1 mm from its edge is 3.0%, against 1.7% in the playground; at 0.2 mm it is 0.8% against 0.1%. Too little to see, so it was not added.

## Washi (branch `washi`)

Sources and what is guessed: `references/washi.md` on the branch. The sliders alone gave a convincing mesh of fibres close up, but plain cream paper at reading size. New setting "Long strands", off by default, and a preset "Washi, blue-black".

- The default look changes by at most 3 levels of 255. Drawing takes 2.1 ms with strands and 1.9 to 2.0 without.
- Blind test `washi-strands` compares 0.25 and 0.8 strands per cm², with the same writing and the same first strands. More strands won 5 to 0, and both repeats agreed, so the preset now has 0.8. Nothing above 0.8 was tested.

## Crossings (branch `crossings`, merged)

Where a fountain pen line crosses ink already there, it lays 15% of the usual dye instead of a second full dose (`layering`). Measurements: `references/photo-targets.md`, "Where lines cross".

- Blind test `crossings`: Alex chose the new version 6 to 2, but only 1 of 2 repeats agreed, and Alex had no preference.
- Tie-break by Fable, blind, on the same 8 pairs beside real crossings: new 6, old 0, can't tell 2 (pale inks at life size). Both repeats agreed. It was 55 to 70% sure, and the life-size pairs were almost impossible to tell apart.
- Fable on both versions: the dark patch still has the exact outline of the overlap, the inner corners stay sharp where real ones fill in a little, burgundy overlaps go near black, and the start of a t bar is pale up to the stem.

## Whiskers (branch `whiskers`)

Ink creeping along single fibres. Compared with bagasse office paper (few, 0.1 to 0.2 mm, with quiet stretches between) and Nagomi washi (many, up to about 0.5 mm). A fibre is thinner than an ink cell, so whiskers are drawn with the scene, not simulated. New setting "Whiskers", off by default: 0.25 mm on "Cheap notepad" and 0.45 mm on "Washi, blue-black".

- **Shape:** smoothly tapered hairs looked like eyelashes. They are now crooked, uneven and blunt, and paler towards the tip. They grow while the line is still wet.
- **Guesses:** how many fibres take up ink, their width (0.045 mm with the ink beside them) and how pale the tips are.
- **Default look:** identical to main in the two shots compared.
- **Speed:** 0.3 to 0.6 ms more a frame at 1600x1130. Close up at 2335x2570, 5.7 ms against 4.3.
- Blind test `whiskers` compares none with the presets' values, on the same writing. **Whiskers won 6 to 1**, and both repeats agreed. The one loss was the notepad at reading size. Other lengths were not tested.

## Ragged edges follow the drawn fibres

The nib's outline and the close-up edge used an invented fibre pattern. Both now read the fibres that make the paper's bumps. Whiskers and the spread of ink through the sheet still have fibres of their own.

| Paper, High | Fine wobble µm: main, branch, real (10% to 90%) | Medium µm: main, branch, real |
|---|---|---|
| Copy | 7.4, 7.4, 5.2 to 7.1 | 13.1, 13.0, 9.2 to 11.8 |
| Cream | 5.7, 5.2, 4.2 to 5.3 | 8.6, 8.4, 8.4 to 10.1 |
| Smooth white | 3.6, 3.2, 2.8 to 3.8 | 6.3, 6.1, 6.9 to 8.9 |

- **Strength:** drawn fibres are thinner than an ink cell, so averaging weakens them. The outline's factor went from 3.5 to 5.2 to make up for it.
- **Ink:** the pictures are at most 2% darker. On Medium, cream is a little too smooth (3.9). Low was not measured (pen-71).
- **Copy paper is too ragged on main too.** It was 6.2 and 9.4 at r128. Whiskers are not the cause; the cause is not known.
- **Speed:** no difference.
- **What shows:** clear close up on washi, slight on other papers, nothing seen at reading size.
- Blind test `fibre-edges`: main against the branch, on the same writing. **No clear result:** the branch won 5 to 2, but both repeats (notepad, near and at reading size) flipped. Both close-up washi pairs went to main, where the change shows most. Not merged.
- **Washi was not matched first:** its edges came out 12 to 23% smoother in fine wobble and 8 to 23% in medium (30 and 15 µm pixels, close-ups; medium at 14x and 30 µm only 4%). Its thinner fibres lose more to averaging. That may be why it lost, but the copy close-up also got smoother and won.
- **Tie-break by Fable, blind, on the same 9 pairs beside real edges: still a tie.** Branch 2, main 2, can't tell 5, at most 60% sure. It chose the branch in both washi close-ups and main in both copy close-ups, the reverse of Alex. It saw no difference in any notepad or reading-size pair.
- **Merged on Alex's decision:** the votes were too hard to call, and edges that follow the visible fibres make more sense. With the filled gaps, fine wobble is 5.0 µm on cream and 3.2 on smooth white, both inside the real range, and 7.6 on copy, still above it. Washi was not made rougher to match its old look.
- **Fable on both versions, most important first:** paper-coloured holes and slits where strokes meet, which the real crops do not have (the branch's copy close-ups have a larger round one); edges cut too hard; notches that do not line up with visible fibres; whiskers too even, like bristles; a blue rim of the same width all round.

## Wet ink fills narrow gaps and corners (branch `joins`)

Where strokes met, ink left small paper-coloured holes, because it only moved onto dry paper when it was deep enough to spill. Wet ink is now also drawn onto a cell when enough of the paper around it is inked.

| Paper, High | Gaps of 0.15 to 0.3 line widths, per 100 widths: main, branch, real | Square corner fill, line widths: main, branch, real |
|---|---|---|
| Copy | 0.47, 0.45, 0.13 | 0.27, 0.22, 0.22 |
| Cream | 0.09, 0.02, 0.03 | 0.10, 0.13, 0.21 |
| Smooth white | 0.00, 0.00, 0.03 | 0.08, 0.08, 0.19 |

- **Not matched:** copy paper's gaps hardly change. Most of those looked at are slits inside narrow loops. Square corners on cream and smooth white still fill too little, and sharp ones slightly too far (0.25 and 0.24 against 0.20 and 0.12). Some small loops on cream now close completely.
- **Edges:** fine wobble is closer to the scans on cream (5.7 to 4.8 µm, real median 4.8), copy (7.4 to 7.1) and smooth white (3.6 to 3.4). Cream pages have 2 to 3% more inked area.
- **Other levels:** the reach is a fixed distance on the paper. Low still shows a few faint pale spots in filled corners.
- **Speed:** the ink step takes 0.71 to 0.83 ms against 0.62 to 0.69. Whole frames differ by less than 0.15 ms.
- Blind test `joins`: main against the branch, on the same writing. **Close: the branch won 4 to 3**, and both repeats agreed (royal blue, teal). Not merged.
- **Won:** royal blue, teal and washi close up, and royal blue at reading size. **Lost:** "kettle" on cream, where small loops close completely; burgundy with the broad stub, where the edges get visibly smoother; the notepad, where little changes. Those reasons are guesses from the pictures.

### Second version: small loops stay open

Filled cells counted as inked for their neighbours, so filling spread: it closed small loops from their ends and smoothed ragged edges. Now only paper the nib touched counts, within 0.29 mm at every quality level.

| Paper, High | Gaps of 0.15 to 0.3 line widths: before, first, second, real | Fine wobble µm: before, first, second, real median |
|---|---|---|
| Copy | 0.47, 0.45, 0.46, 0.13 | 7.4, 7.1, 7.3, 6.1 |
| Cream | 0.09, 0.02, 0.02, 0.03 | 5.7, 4.8, 5.5, 4.8 |
| Smooth white | 0.00, 0.00, 0.00, 0.03 | 3.6, 3.4, 3.5, 3.1 |

- **Trade-off:** edges stay ragged, as the votes seemed to prefer, but the first version was closer to the scans there.
- **Not matched:** square corners still fill too little on cream (0.11 against 0.21) and smooth white (0.06 against 0.19). Copy paper's gaps have not changed. The narrowest loops, such as the top of a small "k", still close.
- **Total ink:** within 0.1% of before. **Speed:** the ink step takes 0.72 to 0.81 ms against 0.62 to 0.65. The pale patches on Low are gone.
- Blind test `joins-open`: 0bf1f0a, where the branch starts, against the second version. Main has since changed how inks mix, so it is not a fair "before". **The second version won 5 to 1.** Kettle and burgundy, which the first version lost, both won. The loss was royal blue "xtk" close up. One of two repeats agreed: washi did, reading size flipped. **Merged.**
- **With ink mixing on main:** what the nib touched is kept beside its dents. Colours match main, and gel and highlighter look the same apart from the joins. A frame takes 1.28 ms against 1.22. `measureDye` totals from before the mixing work cannot be compared with later ones: the dye is now stored in other units.

## Ink mixing and highlighters (branch `mixing`, merged)

Inks now mix by hue and amount instead of adding up dyes (`src/simulation/ink-mixing.js`). Each gel mark keeps its own colour and opacity, so later highlighter tints it. The highlighter's tip seeps where it rests, and lifts dried ink and carries it along (`src/simulation/felt-tip.js`, new setting "Smearing"). Evidence: `references/ball-pens-and-highlighters.md`, "Mixing, overlaps and smearing".

- **One ink alone:** in eight looks, six shift by at most 0.5 levels of 255 on average. "Cheap notepad" (strong colour separation) is 1.5 darker and "Gel, pink" 1.5 lighter in green.
- **A different ink over dry ink** now goes down in full. The same ink still lays 15% (`layering`).
- **Highlighter strength:** one sweep was about 1.4 times as deep as the colour picked. It is paler now, but still deeper than the picker in pink and orange.
- **Known weak spot:** yellow across pink or orange hardly shows. The old version did turn it red-orange, so the screen's limit on red is not the whole reason. Cause not found yet.
- **Speed:** writing 0.5 ms a frame on High in both versions, highlighted web page 0.9 in both, gel 0.54 against 0.46 (small window).
- **Bench numbers:** `middle` and `dye` are now in units of hue (line middle 3.208, was 3.855), so don't compare them with earlier versions.
- **Blind test `highlighter-mixing`: Alex 5 to 5**, both repeats the same. New in yellow writing at both sizes, ink over ink, highlighter over highlighter and highlighter over pens. Old in pink writing, orange over fountain pen at both sizes, gel and repeated passes. Alex asked Fable to break the tie, because this test turns on colour.
- **Tie-break by Fable, blind, on the same pairs beside real photos: new 4, old 2, can't tell 4**, 60 to 65% sure. New in yellow writing at both sizes, ink over ink and highlighter over pens, for the smearing and the duller mixes. Old in highlighter over highlighter (yellow across pink shows there) and gel. Both repeats were "can't tell" again. Merged.
- **The gel pair was unclear:** nothing said the bottom row was opaque white gel. The old version shows it as a grey ghost. Name the pens in later tests.
- **Fable on what is still wrong, most important first:** smears are a grey wash with a separate bar at the stroke's end, where real ones trail from each letter in the pen's colour; highlighter edges are too soft and even, without rims or streaks; stroke ends lack a round pool; red over green goes black instead of brown; the second pass is too even, and orange turns towards salmon.

## Highlighter overlaps and smears (branch `highlighter-smears`, merged)

- **Overlaps:** yellow across pink came out paler than pink, and a second orange sweep turned salmon. Strong light is bleached towards white, and the ink's own glow set that off. Glow no longer counts.
- **Smears:** the tip now grips unevenly, so dragged ink forms streaks. Some ink clings to the tip and trails just behind each letter, the rest tints whole words. A resting tip leaves a rounded pool.
- **Wet ink:** comes away about five times as easily as dry ink (a guess, no photo found). Before, only dry ink was lifted.
- **Other pens:** eight looks without highlighter are the same to the pixel.
- **Speed:** no clear difference on High, but the timings were noisy: medians of 0.7 to 2.7 ms on paper in the branch against 1.1 to 2.4, and 3.4 to 4.0 on the web page against 2.5 to 3.5.
- **Fable, blind, beside about 14 real photos: new 7, old 0, can't tell 2**, 55 to 80% sure. Afterwards, smears were made to start behind the line they come from, as it had noticed.
- **Fable on what is still wrong, most important first:** wet smears are too even across the stroke; writing under the highlighter does not soften or feather; edges and fill are too regular; some overlaps with orange are too red.
- **Blind test `highlighter-smears`, seven shots of smears: Alex chose the new version 7 to 0**, and again in both repeats. Merged. Together with the filled gaps from `joins`, the shots look the same as those voted on (0.4 levels of 255 or less on average).

## Drawings get their own hand (merged 8 Dec)
Drawings now have their own looseness and fluency. Handwriting and calligraphy are unchanged: identical pen tracks, 3 seeds each.

- **Speed:** fluency 0.6 for drawings. Speed spread round a circle falls from 0.45, 0.40, 0.31 to 0.21, 0.18, 0.12 (people 0.15, 0.12, 0.15: careful, normal, fast).
  The slow finish remains, and is slightly worse: 0.33 to 0.34 of the time on the last 15%, from 0.28 to 0.30 (people 0.21 to 0.23).
- **Shapes at looseness 0.8**, from `measure-shape-sizes.py`, medians, with people's from `measure-stylus-shapes.py`:
  circle lumpiness 0.036 at 24 mm (was 0.019, people 0.038 to 0.055); box corners 4.3° off square at 30 mm (was 1.4, people 5.3 to 5.9);
  circle ends 2.4 mm apart at 24 mm (was 1.6, people 3.4 to 3.6, but 2.0 with a pen in Tu 2012, so this sits between). 3 cm lines are unchanged.
- **Size:** errors grow in proportion up to 30 mm of stroke, then slowly. Circle gaps are 2.1, 2.7 and 3.1 mm at 15, 30 and 45 mm across (Tu 1.8, 2.2, 2.6).
  Box gaps are 1.4, 2.4 and 2.9, so small boxes still close a little too well.
- **Bends:** overlapping strokes cut bends short in proportion to size, so a nautilus shell came out smaller than its ribs. The hand now allows for most of that.
- **Pictures use 0.35, not 0.8.** At 0.8, lines that should meet miss each other. 0.35 was chosen by eye. No spiral crosses itself (40 at each of 4 loosenesses).
- Lines are still aimed at where earlier lines should have been, not where they went, so some hatching runs past its outline.

Blind tests: `quick-marks` (plain lines at 0.8, before against new) and `drawn-pictures` (dry ink, exact against 0.35).

## Blind A/B by the user (8 Dec): the drawing hand
- `quick-marks`: new hand 5, before 3. Repeats consistent 2 of 2. It won the box, arrow, long underline, ring and page 1. It lost the circle, the big ring and page 2 (a ring and two underlines).
- `drawn-pictures`: drawn by hand 6, exact 2. Repeats consistent 1 of 2. It lost the teacup, and the mountains once; they won on the repeat.
- So corners and lines are better. Most losses have large round shapes, so the lumps fitted to stylus drawings are probably too strong for paper. That is a reading of few votes.

Softened after the votes, at the user's request: lumps halved, ovalness from 0.32 to 0.25. At 24 mm, lumpiness is now 0.023 and long over short axis 1.13
(people 0.038 to 0.055, and 1.17 to 1.27). Boxes, lines and closing are unchanged. Looked at beside the old hand, not voted on.

## Learned handwriting (branch `pengpt-letters`, merged 8 Dec)
The page now writes whole words with PenGPT's handwriting model, in one of six hands. Learned 1 (`sam`) is the default. Our timing, force and ink are unchanged, and so are the built-in letters: identical pen tracks.

- **Blind test `ink-letters`: learned hands 8, built-in letters 0.** Repeats consistent 2 of 2. Not truly blind, as the two styles are easy to tell apart.
- **Settings, the same on both sides, only the letters differed:** variation 0.8, fluency 0.42, looseness 0.
  Six stills (3 life size, 3 double): letter size 2.4 mm, slant 4°, nib 0.45 mm, cream paper. Two films: letter size 2.8 mm, slant 9°, nib 0.6 mm, Royal blue.
- **Wait:** 1.1 to 1.3 s for a sentence or two, off the main thread. The sheet stays blank until then. If the model fails, built-in letters are used.
- **Still wrong:** words are much wider, so lines break sooner; some i dots are missing; a few words are hard to read; accents, symbols and numbers such as 3.50 use built-in letters.
- **Captures and measurements use built-in letters,** so they stay comparable with earlier ones.
- **Licence:** the model comes from an Apache-2.0 repository. Keep `src/hand/pengpt/LICENSE` with it.

## Drawing: aim, pressure, speed and lift (branch `drawing-motion`, merged 8 Dec with lift and pressure off)
Drawings only. Handwriting and all 11 calligraphy pieces have identical pen tracks, 3 seeds each.

- **Aim:** lines go to where earlier ones really are. Of 5,217 ends that should touch an earlier line, the typical miss falls from 0.16 to 0.02 mm at looseness 0.35, and 90% are within 0.14 mm (was 0.67).
  At 0.8, 90% are within 0.29 mm (was 1.32), so even loose pictures now hold together better than 0.35 did. Planning takes as long as before.
  Moving only the part of a line near the ink made hooks, so whole strokes move. How far ink guides the pen (6 mm) was chosen by eye.
- **Lift while moving, 0.7:** at fluency 0.6, 15 to 20% of the time goes on the last 15% of a line (was 22 to 29%, people 15 to 18%). Pictures take about 15 to 20% less time.
- **Speed:** fluency 0.6, already merged. Spread over the mean is 0.29 to 0.39 on smooth shapes (people 0.25 to 0.35) and 0.52 to 0.57 on cornered ones (people 0.52 to 0.57).
- **Pressure:** builds over 150 ms (artist 150, was 33), no longer follows downstrokes (0.03, artist -0.05, was 0.74), and rises through the line (0.33, artist 0.34).
  That is one artist on a tablet, with strokes of 0.4 s or more. For short strokes, such as hatching, building up over at most 40% of the stroke is a guess.
- **`stylus_speed.py` and `recorded_strokes.py` now use the drawing hand.** They measured the writing hand before. `recorded_strokes.py` was not rerun, as its recordings are gone.

Blind test `drawing-hand-2`: one change in each pair, Royal blue, looseness 0.35. Stills: nib 0.45 mm. Films: nib 0.6 mm.

**Votes, 8 Dec:** one repeat of two consistent.
- Aim 3 to 0: shell, cat and sphere. The sphere went the other way on its repeat. **On.**
- Speed 1 to 0: the face won, the boat was "can't tell". **Stays at 0.6.**
- Lift 1 to 2: it won the teacup film, and lost the sprig film and the sphere's line ends, the last one twice. **Off**, kept as a slider.
- Pressure 1 to 2: it won the sphere, and lost the sprig and the face, both at flex 0.6. **Off**, kept as a slider.

So matching recorded movement and pressure did not look better in ink here. These are few votes. In the losing pairs the old hand leaves darker line ends (lift) and stronger thick and thin (pressure).

## Drawing: finer waves in lines (branch `hand-waves`, merged 8 Dec)
Lines stray in eight waves that get smaller by one rule, instead of a bow and an S. Evidence: `references/drawing-curves.md`, "One rule for bow, S and wobble".

- **Unchanged:** handwriting and calligraphy have identical pen tracks, 3 seeds each. Circles measure the same. Ends that should touch are as close as before (90% within 0.14 mm at looseness 0.35, 0.30 at 0.8). Planning takes as long.
- **Blind test `hand-waves`:** six stills and two repeats, Royal blue on cream, fluency 0.6, pace 1, lift off, tremor 0.012 mm. Looseness 0.35 for four and 0.8 for two. Nib 0.45 mm, houses 0.3.
  Both sides share the same random bows and misses, apart from a 5% smaller bow and 18% larger S, so nearly all of the difference is the finer waves.
- The face and mountains were left out: short curved strokes hardly change.

**Votes, 8 Dec: finer waves 6, bow and S only 0.** One repeat of two consistent: the teacup went the other way the second time, so 7 of all 8 votes. **On**, with no slider of its own: looseness sets the size.

## Drawing: how loose by default? (`pen-95`: stays at 0.35)
0.35 was chosen when pictures fell apart at 0.8. Lines now aim at earlier ink, and on straight edges an ordinary person measures about 1.

- **Blind test `looseness`:** teacup, cat, canal houses and lighthouse, each at 0.35 against 0.6 and 0.35 against 0.8, plus two repeats. Only looseness differs within a pair.
  Royal blue on cream, fluency 0.6, pace 1, lift off. Nib 0.45 mm, houses 0.3. Seed 7 for the 0.6 pairs and 12 for the 0.8 pairs, so the 0.35 drawing is not recognised.
- Read the two levels apart: `reading-60-…` and `reading-80-…` in `key.json`.

**Votes, 8 Dec: 0.35 won 8 to 0**, 4 to 0 against 0.6 and 4 to 0 against 0.8. Both repeats consistent. **Stays at 0.35.**
The question was which looked drawn by someone who draws well. So an ordinary person's errors (about 1) are too large for that, although their finer waves helped. Nothing below 0.35 has been compared since lines began aiming at the ink.

## Ink: smoother drawing back (`pen-99`: on)
Drying film that let go of the paper moved a fixed fifth of a cell each step, whatever the ink or the resolution. It piled up at a hard border and left a dark bead. It now moves at the pace of its own edge, and ink that has let go does not climb into deeper ink that has also let go.

- **Blind test `drawing-back`:** pale ink, writing and a wavy line, dry, and a wavy line still wet after 3 seconds. Six pairs and two repeats. Only the drawing back differs within a pair.

**Votes, 8 Dec: smoother drawing back 6, before 0.** Both repeats consistent. **On.**
Still there: teal ink on smooth paper shows a faint line across the stroke while wet, at Finest. README Figure 2 therefore keeps the effect off.

## Ink: bleeding where a pen rests
A pen that rested left a small, hard-edged blot, as ink hardly moved sideways inside the paper. Now paper that is nearly full passes ink on faster and takes it up faster, and dye catches on the fibres on its way, so blots grow and get paler outwards. It depends on the paper's absorbency. The rates are set by eye, not from photographs.

- **Mostly unchanged:** ordinary writing. On cream no inked pixel changes visibly, and on the notepad 2% do. Speed is the same. Dye is kept to about 1 part in a million, and blots are about as large from Low to Ultra.
- **Levels off:** a blot on the notepad stops at about 3 mm, where the paper dries as fast as the pen feeds it.
- **Blind test `ink-bleed`:** nine shots of resting pens, pauses and scribbles, two of ordinary writing, and two repeats. Captured on WebGL with `capture-bleed.js`.

**Votes, 26 Dec: ink bleeds 10, before 1.** Both repeats consistent. All nine shots of resting pens, pauses and scribbles went to the bleed. **On.**
- The loss was writing on the notepad, both times. Neither pair of writing counts: the old version's page lacked its fonts, so its canvas was 16 px narrower and the same writing was sampled differently. With matching pages, the voted version changed 9.8% of the inked pixels on the notepad and none on cream.
- Afterwards the paper was made to pass ink on only when it is fuller (0.4 to 0.7, from 0.25 to 0.6), which brought that 9.8% down to 2%. Blots are slightly smaller than in the test. This last step has not been voted on.
- `prepare.py version` now unpacks `assets` and `vendor` as well, so that pages match.

# Photo targets

Real pictures we judge renders against, at the same scale. This is move 1 of [plateau-advice.md](plateau-advice.md).

## Reading size: Waterman Serenity Blue, flat scans
`~/Pictures/mountain-of-ink/images/waterman-serenity-blue/`. The blog's copyright: compare only. Same ink, five nibs, dry.
Scale assumes the usual 5 mm between dots: about 58 µm per pixel, close to our default zoom.

| Scan | Paper | Our shot |
|---|---|---|
| 4 | Rhodia, cream | `scan-cream` |
| 6 | TR68 Tomoe River, smooth white | `scan-smooth-white` |
| 8 | Leuchtturm | none yet |
| 10 | Copy paper | `scan-copy-paper` |

Capture the shots, then run `visual-tests/compare-with-photos.py <round> <sheet.png>`.

Limits: the scanner's light, sharpening and colour processing are unknown, so grain and exact colour are only guides. Only dry ink. Wet ink and close-ups still need targets.

## First comparison, 7 December, `main` (r119)
Inside the strokes, with the paper as 1. The ink colour was picked by eye from the scan.

| | Red | Green | Blue |
|---|---|---|---|
| Real, smooth white paper | 0.17 | 0.15 | 0.70 |
| Ours | 0.08 | 0.07 | 0.39 |

### What gave ours away: five independent judges
Each judge (Fable) saw all three pairs with sides shuffled, and was told to ignore handwriting, layout and dots. Counts are judges out of five.

| Tell | Paper | Judges |
|---|---|---|
| Pale stripe down the middle with darker bands either side, like a glossy tube | cream, smooth white | 5. First thing seen at reading size for 4 |
| No flat washes with sudden pale-to-dark steps, pale starts and dark pooled ends | all | 5. First thing seen for the fifth |
| Edges perfectly smooth and soft; real ones are crisp and finely ragged | cream, smooth white | 5 |
| Even fringe of spikes all round the stroke; real roughness is patchy | copy | 5 |
| Regular, rippled paper grain unrelated to the ink; real paper is mottled with flecks | all | 5 |
| One hue; real ink goes from pale blue to violet or pink where it pooled | cream, smooth white | 4 |
| Bright blue halo outside the stroke | copy | 4 |

What ours gets right: darker crossings and a believable ink hue. Three judges also praised the cream paper colour.

Claude also measured ours as about half as bright as real ink. Only the copy paper render was called too dark by judges, so check that after the tone is fixed.

### Parameters or simulation: first sorting
Eight trial settings each on cream and copy paper, with `main` (r119). Few trials, so "simulation" means no setting tried came close.

| Tell | Kind | Evidence |
|---|---|---|
| Spiky fringe, copy paper | Parameters | `feathering` 0.5 to 0.2 removes most of it |
| Bright blue halo, copy paper | Parameters | `dyeSplit` 0.85 to 0 removes it |
| Dull colour | Parameters | `inkColor` #4a44d0 brings blue to 0.54 (real 0.57) on copy paper. Red and green are still about half of real, so it needs a proper fit |
| Pale stripe, good paper | Both | Dark edges at 0 removes it, but the line is then darkest in the middle, like an airbrush. Real ink is nearly flat across |
| Sudden tone steps, pale starts, pooled ends | Simulation | Flow, absorbency, pressure and hesitation only gave soft fades |
| Violet where ink pools | Not tested | Sheen, or a mix of dyes |
| Finely ragged edges, good paper | Not settled | More feathering and absorbency roughened them slightly |
| Mottled paper | Probably simulation | Roughness and fibre settings change the ripple but give no mottling |

Best so far, copy paper (from "Cheap notepad"): strength 0.7, inkColor #4a44d0, dyeSplit 0, feathering 0.25, fibres 0.3, scatter 0.005, absorbency 0.6.

The scans were sharpened: a white outline runs round the ink. So part of their crisp edges, dark rim and grain comes from processing.

### What the scans can and cannot tell us
We do not imitate the sharpening. Its outline is at most 7% brighter than the paper and about 2 pixels wide, so it was mild. `fit-to-scan.js` softens both pictures and compares only what mild sharpening barely moves; `check-score.js` proves it.

- **Read from the scans:** tone and colour inside the line, how much they vary along it, line width, ink laid down per length, blotches, faint bleeding beyond the line.
- **Not read from them:** the rim, the pale stripe, crisp or ragged edges, fine grain. These need close-ups, or judging by eye.
- **Target:** two parts of one real page score 5 to 10 against each other, about 7. Scores near that are as good as the scans can show. Scores from before this change are not comparable.

### Which histograms help
Each was judged by how far our fits were from the scans, against how far two parts of one real page are from each other. Letters were first made the same size as the real ones.

| Compared | Smooth and copy paper: times the difference within a page | Use |
|---|---|---|
| Histogram of tone | 0.7 to 1.6 | Already in the score as five points. Little left to gain |
| Hue as the ink gets darker | 1.5 to 4.1 | Added as "violet shift" |
| Tone change over 8 to 16 pixels, 0.5 to 1 mm | 4 to 14 | Added. Ours changes 1.5 to 1.7 times too much |
| Slope between neighbouring pixels | 7 to 14 | Left out: sharpening moves it too much |

### Pale starts and dark borders along a stroke: ink drawing back, 7 December
**What the scans show:** pale areas sit where strokes start, at full line width, with one hard border and dark ink after it. A thin, darker, redder line lies at the border. So the liquid may have drawn back from the free end and left a stain.

**Model, off by default (`recedingAngle` 0):** the film lets go at the end where the pen landed on dry paper, once its edge is flatter than the receding angle. Its speed follows surface tension, viscosity and how steep the ink ahead is. What it leaves is set by `stain`.

**One straight stroke: works.** 8 degrees, stain 0.1, `deepFlow` 600, tone every 0.2 mm: 0.5 0.5 0.6 1.0 2.0 2.0 1.8 1.7 1.6, easing to 1.4.

**Writing: fails.** Light-to-dark range with the `new-film-1-refined` settings. "On" is 12 degrees, stain 0.3, `deepFlow` 60:

| Paper | Real joined | Real capitals | Joined, off | Joined, on | Capitals, off | Capitals, on |
|---|---|---|---|---|---|---|
| Cream | 0.80 | 1.19 | 0.74 | 0.75 | 0.73 | 0.78 |
| Smooth white | 0.52 | 1.05 | 0.61 | 0.66 | 0.57 | 0.64 |
| Copy paper | 0.60 | 0.96 | 0.73 | 0.75 | 0.72 | 0.78 |

- **Why: too little ink moves, not settled further.** Share of the line more than 20% paler or darker than its own median, capitals:

  | Paper | Real pale | Ours off | Ours on | Real dark | Ours off | Ours on |
  |---|---|---|---|---|---|---|
  | Cream | 17% | 8% | 11% | 19% | 10% | 10% |
  | Smooth white | 16% | 5% | 8% | 13% | 2% | 4% |
  | Copy paper | 16% | 6% | 9% | 11% | 8% | 8% |

  It moves the right way, about a third of the distance in pale ink and less in dark. By eye only about nine of our strokes start on dry paper and draw back. Drawing back is not ruled out. The missing dark ink is the larger gap.
- **It also looks worse:** near-white tips at low `stain`, dark specks along the edges at larger angles.
- **Where the dye is:** on smooth paper about 95% still floats in the film after 1 s, so it can move. On more absorbent paper (0.29, as fitted for cream) half has soaked in by then.
- **Drying time 20 instead of 7:** no more contrast at the same angle and stain. With `deepFlow` 60, 12 degrees and stain 0.3, smooth white capitals fell from 0.64 to 0.51.
- **`deepFlow`** makes deep ink level faster, as the physics says it should. It stops ink heaping at the border, but evens out tone (0.57 to 0.47 in capitals at 600, pull-back off) and runs along crossed lines. 0.8 and 1 mm from a crossing, dye against a plain line: 1.02 and 1.02 at 0, 1.14 and 1.09 at 60, 1.25 and 1.21 at 600.
- **Not run:** `compareQuality` and the stripe check.

Tried and dropped: letting go cell by cell (speckles), letting go anywhere (breaks in the line), an edge that only enters thin ink (blocks itself with the ink it pushes), an edge at full speed whatever is ahead (heaps up to 46 times normal tone).

### Fits depend on page size
The same settings scored 7.55 in a page 1024 wide and 7.22 at 1597 by 1518. Fit, refine and capture at 1597 by 1518. The app resets a size Claude sets when its turn ends.

## Where ink is pale and dark inside letters (7 December)
Measured with `visual-tests/measure-pooling.py` on 193 Mountain of Ink sheets (58 inks, 4 papers, probably one hand). Tone is log density against the picture's median: 0.1 is about 10% denser.

| | Real, range of paper medians | Ours, r129 |
|---|---|---|
| Top eighth of a letter | -0.12 to -0.17 | +0.04 to +0.16 |
| Bottom eighth | +0.03 to +0.09 | +0.04 to +0.19 |
| Line width, top eighth | -0.10 to -0.11 | -0.02 to +0.04 |
| Tone range inside a letter, 10% to 90% | 0.42 to 0.53 | 0.24 to 0.42 |
| Width range inside a letter | 0.32 to 0.40 | 0.21 to 0.29 |
| Rising lines against upright ones, mid-height | 4-9% paler, 6-14% thinner | about the same |

- **Earlier ranges were inflated:** each sheet mixes five nibs. Compare inside letters.
- **Other writers**, from pen-blog photos with the lighting evened out, sharp or not, pens not checked: bottoms darker than tops on 39 of 39 Inkxplorations sheets (top -0.26), 66 of 86 at UK Fountain Pens (-0.11), 12 of 22 at The Serial Doodler (-0.05), 5 of 9 at Spilling Hazard. So it is common but depends on the hand: a setting, not a rule.
- **Not ink running downhill:** the lower side of a level line is not darker.
- **Why our tops were dark:** the nib feeds too slowly, so ink builds up wherever the pen slows. `feedSpeed` 8 instead of 2.6 takes the tops of capitals on cream from 0.16 to 0.06, but also evens out the tone too much (range 0.40 to 0.27).
- **Why more pressure did not help:** it changed width, not ink depth, and the downstroke term was zero at tops and bottoms.

**Change tried:** pressure on downstrokes builds up over 0.1 s (`downstrokes`), and pressing leaves a deeper film (`pressureFlow`). With `feedSpeed` 8, `pressureFlow` 1, `downstrokes` 1, on cream and smooth white: top -0.14 to -0.28, bottom +0.14 to +0.19, tone range 0.49 to 0.60, width range 0.28 to 0.35. One picture per hand and paper. The values were chosen to fit these sheets, so the match does not prove the cause.
**Still off then:** bottoms too dark, rising lines not thinner, sharp pale-to-dark borders not explained. See the next section.

## Sharp borders between pale and dark ink (7 December)
Measured with `visual-tests/measure-borders.py` on 201 Mountain of Ink sheets. It sees nothing within about one line width of a join or an end.

- Real ink has 1.7 to 2.0 borders per 100 line widths. Ours had 0 to 0.7, and sharpening does not create them.
- By eye, in 36 crops: flat pale patches over arches, loops and stroke starts, ending in a clean border across the line. On smooth papers the dark side faces the nearest join about 70% of the time.
- **Likely cause, not proven:** the thin film lets go of the paper and draws back into fuller ink beside it.

**Change:** the film lets go at weak spots chosen per stroke: where it starts on dry paper, and from where the pen presses lightest until it bears down again.
Letting single cells tear gave specks along the paper's grain, twice. With `recedingAngle` 10 and `stain` 0.45, joined writing has 1.7 borders per 100 widths on smooth white and 1.0 on cream; capitals on smooth white 1.3.
Tops are -0.16 and bottoms +0.06 on smooth white (real -0.16 and +0.03). One picture each.
**Still off:** too few borders on cream, bottoms on cream +0.12 (real +0.06), rising lines only 0 to 6% thinner (real 6 to 14%, but real sheets mix in broad nibs), and width varies too much inside letters on smooth white (0.57 against 0.32).

## Colour changes with thickness (7 December)
Measured with `visual-tests/measure-colours.py` on 201 Mountain of Ink sheets: 58 inks, 4 papers. Each channel's absorption is fitted as thickness to a power. A single dye has power 1 in every channel.

| Rule | Median colour miss at the palest and darkest parts | Worst tenth |
|---|---|---|
| One dye | 4.1 | 11.3 |
| Weakly absorbed colours grow faster, same rule for every ink | 2.8 | 7.4 |
| Powers taken from the same ink's other papers | 2.2 | 5.7 |
| Each sheet's own powers | 1.2 | 3.6 |

Misses are Lab distances: 2 is just visible, 10 is obvious.

- **It belongs to the ink, not the paper:** powers differ by 0.05 to 0.07 between papers for one ink, and far more between inks. Many blues have about 0.65, 0.8 and 1.5 for red, green and blue.
- A few inks reflect more red where thick, probably sheen. This rule leaves that out.
- Scanner limits and JPEG colour blur may exaggerate the weakest channels.

**Change:** "Colour change" (`deepening`) is the general rule, and "Thick ink leans to" (`thickColor`) is what is particular to an ink.
Over 12 inks our pictures missed the real powers by 0.16 on average with neither, 0.12 with the general rule at half strength, and 0.03 with each ink's own lean too.
The leans were worked out from the same 12 inks (`visual-tests/ink-leans.json`), so the last number shows the setting can match an ink, not that it predicts new ones.
`deepening` 1 now means the rule at that half strength plus the lean, and 0 means neither. It is 0 by default, because it did not win a blind test.

## Thin dark rims (7 December)
Measured with `visual-tests/measure-rims.py` on 201 Mountain of Ink sheets, in lines about 0.6 mm wide. The number is how much more dye the very edge holds than the middle, fading over about 0.06 mm.

| Paper | Real, 10% / median / 90% | Ours before, fitted settings | Ours now |
|---|---|---|---|
| Tomoe River (smooth white) | -0.15 / +0.22 / +0.58 | -0.57 | +0.16 |
| Leuchtturm | -0.09 / +0.17 / +0.62 | not rendered | not rendered |
| Rhodia (cream) | -0.16 / +0.09 / +0.39 | -0.52 | +0.13 |
| Copy paper | -0.24 / -0.11 / +0.08 | -0.80 | -0.05 |

- **About half of the dark outline seen in the scans is sharpening.** It also brightens the paper beside the ink, by 5 to 10% of the step from paper to ink, so it can be modelled and taken out.
- **Read brightness, not one colour.** The JPEGs keep colour at half resolution, and single channels gave anything from no rim to a strong one.
- **It belongs to the ink, and needs good paper:** the same inks have it on the three better papers (correlation 0.74 to 0.82).

**Change:** dye spread through our wet film at 0.01 mm² per second, about 25 times too fast, which undid the rim as it formed. `dyeDiffusion` is now 0.0004, as for small molecules in water (general knowledge, not measured in ink).
The rim then comes from drying alone, so `edgeDarkening` is 0 by default and only adds to it. Paper that soaks up more has less of it.
The old fits also spread light over 0.11 to 0.14 mm, which blurred every edge. `fits/rims-1.json` uses 0.03, with absorbency 0.17 to 0.19, and less tooth so that the paper's grain looks as before. Those were set by hand from these numbers, not by a new fit.
More soaking in left fewer borders from ink drawing back, so `stain` went from 0.45 to 0.4: now 1.3 to 1.7 per 100 widths on smooth white and 1.0 to 2.0 on cream, over three texts (real 1.7 to 2.0).
**Still off:** the pale halo after sharpening is 0.03 to 0.05 against 0.07, so our edges are still slightly soft.

## How our ink dries (7 December, after `r132`)

Checked on the word "wet", stopped while still wet, at High quality. Seconds a typical spot (and the longest-lasting tenth) keeps more than 4 µm of liquid, about where it stops looking wet:

| Look | As it is | Paper that soaks up almost nothing | Drying time setting |
|---|---|---|---|
| Royal blue | 1.7 (2.4) | 2.6 (3.5) | 7 |
| Burgundy, broad stub | 2.1 (2.9) | 3.0 (4.2) | 7 |
| Teal, red sheen | 5.9 (7.6) | 7.1 (9.0) | 13 |

- **The soft clouds are still there.** Burgundy and teal dry as blurred dark smudges that shrink along the middle of the stroke. Royal blue does it less.
- **Cause: the wet look fades over too wide a range of film depth**, 0.01 to 0.14 units (0.5 to 8 µm), in `scene-renderer.js`. With the wet look off, the same moment has no clouds, so the dye is fine. Damp paper is not the cause either.
- **A narrow range (0.06 to 0.09) gives clear wet islands**, as in video WWcag_bA_3U. The border is then too smooth, like a cut-out. (Corrected: a first try at setting the liquid level against paper height looked soft, but that page had an old, flatter paper in its cache. It does work, and the fix below uses it.)
- **Ink dries too soon.** The setting is the time for a 55 µm film, but a typical line holds about half of that, and soaking takes more. Real letters still have wet and dry parts side by side after 3 seconds. Smearing for 30 seconds on Rhodia is the upper limit.
- Only stills were looked at. Changing the drying time could also change the dry rims and pale patches, so check those again.

### A fix that lost (branch `drying`, not merged)

It lost its blind test 1 to 6, and a calmer version lost 0 to 6. The old drying stays. See `visual-tests/progress.md`.

A spot now looks wet when the liquid stands higher than the paper there, so wet patches have clear borders shaped by the paper. Drying time now means a normal line, and everything tied to drying runs about 4.5 times slower.

Seconds a typical spot (and the slowest tenth) stays wet: royal blue 7.8 (11), burgundy 9.1 (13.3), teal 26.3 (33.7), cheap notepad 1.7 (2.6). Captions on 27 Mountain of Ink pages give middle values of 20 to 30 s until ink stops smearing, which is an upper limit for looking wet.

| Once dry | Smooth white | Cream | Copy |
|---|---|---|---|
| Dark rim, before | +0.16 | +0.13 | -0.05 |
| Dark rim, after | +0.19 | +0.14 | -0.04 |
| Pale borders per 100 line widths, after, three texts | 2.12, 1.74, 1.55 | 1.68, 1.32, 1.27 | 2.18, 1.54, 1.57 |

Real rims: Leuchtturm +0.17, Rhodia +0.09, copy paper -0.11. Real borders: 1.7 to 2.0. Ink that stays wet longer lets go of the paper at more weak spots, so "Draws back" went from 10 to 7 degrees to keep the borders in range.

**Left over:** burgundy shows a small black bead and line at the top of the "w" for several seconds while it dries. Teal already had similar beads before. A lower limit on how far a bead can shrink did not help.

## Second judging against the scans, 7 December (`r133`)
Five fresh judges (Fable) each saw six shuffled pairs: writing on three papers, bare cream and smooth white paper, and one pair where both were real. Built with `visual-tests/judge-pairs.py` from round `judge-r133` (fit `rims-1`, High, light direction 112°, paper colour matched to the scan).

**Nobody was fooled.** All five were right on all six pairs, including the one where both were real. They were 80 to 90% sure on writing and 65 to 85% on bare paper.

| What gave ours away | Judges | Bead |
|---|---|---|
| Soft, even edges without a crisp darker rim. First thing seen for 4 | 5 | `pen-69` covers ragged edges only |
| Tone too even inside strokes: no pale centres, sudden steps, or dark pools at turns and ends. First thing seen for the fifth | 5 | `pen-33` |
| Crossings look like see-through layers, not one pool with its own edge | 5 | |
| One hue; real ink turns violet or red where thickest | 5 | `pen-22`, `pen-24` |
| Paper grain lacks the scans' faint vertical streaks | 5 | Mostly our light, see below |
| Starts and ends of strokes are all the same round caps | 4 | `pen-33` |
| No stray specks or fibres in the paper | 3 | |
| Paper looks slightly embossed | 2 | |
| Even, fuzzy fringe on copy paper | 1 | |

Right: ink hue, how the ink sits on cream, and the strength of the paper grain.

**Against `r119`:** nobody mentioned the pale stripe (5 judges then) or the blue halo (4). The spiky fringe went from 5 to 1. Edges, tone steps and single hue remain. The pictures were set up differently, so compare counts loosely.

**Edges, measured.** Width in pixels, real and ours: cream 2.50 and 2.34, smooth white 1.78 and 2.23, copy 1.85 and 2.52. So ours are softer on two papers of three. The scans were sharpened, which explains part of it. Not tested: an ink cell on High (64 µm) is larger than a pixel here (about 57 µm).

**Streaks, measured.** Strength of vertical streaks over level ones, for waves of 0.15 to 0.4, 0.4 to 1 and 1 to 3 mm:

| Paper | Real | Ours, light at 112° (judged) | Ours, light at 0° | Ours, light at 180° |
|---|---|---|---|---|
| Cream | 3.35, 2.31, 1.51 | 0.25, 0.55, 1.28 | 3.01, 1.99, 1.41 | 3.05, 2.02, 1.61 |
| Smooth white | 3.86, 4.07, 1.91 | 0.26, 0.45, 1.14 | 3.24, 2.38, 1.30 | 3.26, 2.17, 1.61 |

Light from the side brings most of it back with no change to the paper, so the scanner's light probably came from the side. Light future comparisons that way. Smooth white still has stronger streaks at 0.4 to 1 mm than ours. Nobody has judged the side-lit version.

## Where lines cross (8 December)
Measured with `visual-tests/measure-crossings.py` on 857 crossings in Mountain of Ink scans (4 papers, probably one hand). Density in the middle of the crossing against the same lines further out:

| | Half lie below | 90% lie below | Over 1.5 | Over 1.9 |
|---|---|---|---|---|
| Real, Leuchtturm | 1.07 | 1.30 | 2% | 0 |
| Real, Tomoe River | 1.08 | 1.30 | 1% | 0 |
| Real, Rhodia | 1.20 | 1.47 | 9% | 0 |
| Real, copy paper | 1.22 | 1.48 | 8% | 0 |

Real extra ink ends about half a line width out, at the edge of the other line.

**Ours depended on the wait.** Plain crosses with the `rims-1` fit: about 1.2 when the second line came 0.2 s later, 1.4 to 1.5 after 1 s, with extra ink a whole line width along the arms, and about 1.9 to 2.0 from 2 to 4 s on. That last one is the judges' "see-through layers".

**Cause.** The nib topped up liquid but ignored dye that had dried or soaked in, so a dry crossing got a second full dose. Our ink dries in 2 to 4 s. Real ink probably stays wet longer, so the nib only tops it up.

**Change.** `layering` is the share of new dye laid where a full line of ink already lies: 0.15 for fountain pens, 1 (as before) for other pens, which were not measured. Headless crosses (`cross-0.2` to `cross-10` in `ink-bench`), median of each look, waits of 0.2 to 4 s:

| Look | Before | After |
|---|---|---|
| Royal blue | 1.15 to 1.76 | 1.15 to 1.21 |
| Burgundy | 1.12 to 1.70 | 1.10 to 1.29 |
| Notepad | 1.27 to 1.35 | 1.05 to 1.17 |
| Teal | 0.97 to 1.39 | 0.97 to 1.16 |

Plain lines lose under 0.5% of their dye. A pen resting 0.2 s loses 0.4% on default paper and 6% on the notepad.

**Not settled:** how dark a crossing over ink that dried hours ago should be, as the waits in the scans are unknown. After 1 s a little ink still runs along the crossed line. Only one blog was measured. The outline of the crossing ("its own edge") was not measured.

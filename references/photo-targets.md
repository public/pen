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

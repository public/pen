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

What gives ours away, as seen by Claude. Independent judging is still to do (`pen-30`):
- Ink too dark and dull. Real ink stays vivid even where it is dense.
- Tone fades softly, as if airbrushed. Real tone changes in crisp steps where strokes overlap or a pool stopped.
- On good paper, edges are perfectly smooth. Real ones are slightly rough.
- On copy paper, far too much feathering, with a bright blue fringe. Real copy paper shows only slightly rough edges.
- Paper looks embossed with soft bumps. Real paper shows fine, nearly flat texture.
- Letters are too regular.

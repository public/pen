# Rollerball, gel and highlighter: what real samples show

Looked at on 7 December 2026, in close-ups from the pen blog pictures in `samples/pen-blogs/samples`. Going by file names, the collection has 167 rollerball, 319 gel and 64 highlighter pictures. The pictures belong to the blogs, so only numbers are kept here.

## By eye
- **Liquid rollerball (uni-ball eye type):** one even width, very dark throughout, rounded ends, almost no shading.
- **Gel:** one even width, solid colour that barely darkens where lines cross. Light colours show on dark paper.
- **Highlighter:** flat colour, slanted ends, a darker band where strokes overlap. Black text stays black.

## Colour, as % of the paper beside it (red/green/blue)
These are photos in unknown light, so they are rough targets.

| | Real, middle | Real, range | Ours |
|---|---|---|---|
| Rollerball, blue (4 pictures) | 6/11/49 | 3–8 / 6–16 / 35–59 | 4/9/48 |
| Gel, blue (6) | 2/6/31 | 0–5 / 1–7 / 23–41 | 4/6/32 |
| Gel, pink (7) | 71/13/32 | 57–100 / 2–22 / 18–43 | 80/9/32 |
| Highlighter, yellow | 97/100/26 | | 103/109/18 |
| Highlighter, pink | 113/44/62 | | 107/31/58 |

- **Rollerball and gel:** the middle of thin lines, with the same script for real and ours. The pictures were picked by hand to show plain blue or pink writing. An average of every picture the script found also took in pen barrels, notebook covers and near-black inks, so an earlier table here was too dark.
- **Highlighters:** measured earlier with a simpler script, on all the pictures that had the colour.
- Black rollerball has not been measured.

## What is guessed
How much ink stays liquid, how much pressure matters, skipping and denting in `src/simulation/ball-pens.js`, and the opacity of the gel looks. None of these has been measured.

## Known limits
- A sheet has one gel colour and one opacity. Changing either changes the gel already on the page.
- How strongly highlighter over gel glows. It tints gel and glows on it as on white paper; no photo of that was found.

## Mixing, overlaps and smearing
Looked at on 8 December 2026, in pen blog photos and five scans of an ink mix beside its two ingredients.

- **Mixes in the bottle:** adding up dyes misses the real colour by 19.7 on average, mixing hue by Kubelka and Munk's rule with filter-like depth by 7.1 (CIE76, depth fitted). Splitting light into 31 bands gives about 5, for a lot more work.
- **One stroke over another:** measured at eight overlaps in two photos, one of which looks wrongly picked. The two rules are about level, so the new one rests on the bottled mixes. Real overlaps are often darker than either rule says.
- **Ends:** most strokes end in a small darker patch where the tip rested, some with a rim.
- **Smearing:** one photo has an orange highlighter over six kinds of writing. Fountain pen ink drags in streaks and collects at the ends, rollerball less, gel slightly, ballpoint and marker hardly.
- **Smearing in more photos:** of 11 with fountain pen, rollerball or gel under highlighter, about half show hardly any. Where there is some, it lasts for whole words, runs in fine streaks, and can start dirty from the stroke before. Ends are round dots under round tips, and short uneven bars or D shapes under chisels.
- **Wet ink:** no photo found of highlighter over ink that had not dried.

### Still guessed
How fast the tip seeps, lifts ink and lets it go (`src/simulation/highlighter.js`). They were set by eye against those photos. How much more easily wet and damp ink come away than dry ink (`src/simulation/felt-tip.js`) is a guess without any photo.

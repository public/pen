# Rollerball, gel and highlighter: what real samples show

Looked at on 7 December 2026, in close-ups from the pen blog pictures saved on this Mac in `~/Pictures/pen-blogs/samples`. Going by file names, the collection has 167 rollerball, 319 gel and 64 highlighter pictures. The pictures belong to the blogs, so only numbers are kept here.

## By eye
- **Liquid rollerball (uni-ball eye type):** one even width, very dark throughout, rounded ends, almost no shading.
- **Gel:** one even width, solid colour that barely darkens where lines cross. Light colours show on dark paper.
- **Highlighter:** flat colour, slanted ends, a darker band where strokes overlap. Black text stays black.

## Colour, as % of the paper beside it (red/green/blue)
These are photos in unknown light, so they are rough targets. The gel medians mix different inks: blue includes navy, pink includes magenta.

| | Real median | Ours |
|---|---|---|
| Highlighter, yellow | 97/100/26 | 103/109/18 |
| Highlighter, pink | 113/44/62 | 107/31/58 |
| Gel, blue | 2/7/27 | 6/12/48 |
| Gel, pink | 52/6/21 | 85/12/36 |

Ours were measured before gel coverage was stored separately and before gel and rollerball were fixed to leave more ink. They have not been measured again since.

## What is guessed
How much ink stays liquid, how much pressure matters, skipping and denting in `src/ball-pens.js`, and the opacity of the gel looks. None of these has been measured.

## Known limits
- A sheet has one gel colour and one opacity. Changing either changes the gel already on the page.
- Highlighter does not tint gel, so white gel under highlighter would stay white.

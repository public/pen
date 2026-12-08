# Writing samples from pen blogs

Alex's list of 20 pen blogs, collected 7 and 8 December 2026: **31,918 writing samples from 18 blogs, 19.9 GB**, and **806 photos of blank paper**, 0.5 GB, picked from about 75,400. 665 samples are exact copies of another picture; `sha256` in `samples.csv` finds them.

Everything is in `samples/pen-blogs/`, which is not in git. The blogs' copyright: compare only.

| Path | Holds |
|---|---|
| `samples/<site>/<post>/` | Writing samples at the largest size the blog serves |
| `samples.csv` | One row per sample: post, caption, text before the picture, and a guess at the kind of pen |
| `paper/<site>/<post>/`, `paper.csv` | Blank pages, with their size in pixels |
| `index/` | Every post picture found, wanted or not |
| `labels/` | Handwriting scores from macOS Vision. The small copies they were made from (`thumbs/`) were deleted on 8 December; checking more pictures by eye means fetching them again |
| `reviewed.json` | Decisions that override the scores: 4,608 made by eye, and the 3,673 in `ink-added.json` made by the classifier |
| `paper.json` | By-eye decisions for blank paper: paper, back of page, ink or no |
| `rejected/` | 868 pictures saved at first, then moved out because they show no ink on paper |

Scripts, all resumable: `~/.claude/scripts/pen-blogs/`. Run `index.py`, then `thumbs.py`, then `collect.py`. After changing `reviewed.json`, run `set_aside.py --move`, then `collect.py` again. `collect_paper.py` saves the blank pages.

## Counts

| Blog | Samples | Blank paper |
|---|---|---|
| The Pen Addict | 7,681 | 407 |
| The Writer's Armory | 5,417 | 5 |
| Inky Inspirations | 4,651 | 0 |
| Fountain Pen Pharmacist | 3,930 | 6 |
| InkXplorations | 3,223 | 6 |
| Writing at Large | 1,581 | 54 |
| The Gentleman Stationer | 1,395 | 157 |
| The Serial Doodler | 1,137 | 12 |
| Pen Paper Pencil | 946 | 45 |
| UK Fountain Pens | 827 | 31 |
| Writing for Pain and Pleasure | 304 | 24 |
| The Poor Penman | 293 | 46 |
| Pens and Junk | 196 | 4 |
| Hand Over That Pen | 136 | 2 |
| Scribble Jot | 117 | 7 |
| Pen Collection Geekery | 46 | 0 |
| Spilling Hazard | 37 | 0 |
| The Pen Guy | 1 | 0 |

| Pen (`medium_guess`) | Samples |
|---|---|
| Fountain pen | 21,100 |
| Gel | 589 |
| Pencil | 537 |
| Ballpoint | 505 |
| Fineliner or felt tip | 210 |
| Rollerball | 196 |
| Highlighter | 67 |
| Unknown | 8,714 |

`medium_guess` comes from words in the post title, file name and caption. Check it before using a picture as a target.

By `shows`: 2,445 swatches, 1,519 backs of pages, 1,338 ink tests, 782 close-ups, 291 splats. These come from names, so many more are marked only "writing".

## How samples are picked
- Kept: ink or pencil visible on paper, including swatches, splats, drawings and show-through. Not kept: blank paper, bottles, boxes, pen shows, print, and hands holding pens with little or no writing.
- Automatic: a handwriting score of 0.3 or more; a file name or caption that says swatch, splat, ink test, sheen and so on; or 0.1 or more if it says "macro".
- Four blogs need only 0.1, because nearly all their low scores were real ink: Fountain Pen Pharmacist, InkXplorations, Inky Inspirations, The Serial Doodler.
- Other pictures scoring 0.1 to 0.3 were checked by eye, unless Vision was fairly sure the subject was a pen (0.5 or more); those were mostly skipped. A small classifier (`features.py`, `clean.py`) then flagged doubtful ones, and those were checked by eye too: 11 of 100 it called clearly bad were real ink.
- Vision gave many real pages, swatches and close-ups no handwriting score at all. A second classifier (`rank_ink.py`) ranked what was left, and everything scoring 0.9 or more was added without a by-eye check.
- **Still left out: roughly 2,600 ink pictures** that score lower (`ink-scores.json`). Alex chose 0.9 and over only, 8 December. In random sets of 60, about 45 were ink at 0.7 to 0.9, 28 at 0.5 to 0.7, and 10 at 0.3 to 0.5.
- Expect about 1 to 2% junk: 1 of 100 random pictures was bad in the first set, and 1 of 60 in the added one.

## Blank paper
- Open notebooks, lined, dot and grid pages, page edges and a few close-ups, checked by eye on small copies. Faint show-through may remain in some.
- 436 of the 806 are 2,000 pixels or more on the long side; 92 are under 1,000.
- Ranked by `rank_paper.py` from the by-eye decisions, and checked down to the last 100, where 19 were still blank paper, mostly with a pen or cover in shot. So some are missing, probably dozens.
- **Close-ups of the surface**: handmade jute, flax, abaca and cotton sheets (`carriage-house-papermaking-kit`), washi (`yamamoto-paper-tasting-washi`, `sutenai-recycled-washi`), laid paper (`g-lalo-toile-imperiale`), and dot grid at 4,032 pixels (`hahnemuhle-finenotes`).

## Where to look first
- **The Writer's Armory**: the same ink on Rhodia, Tomoe River and Leuchtturm, front and back, with seven nibs on each sheet. Also close-ups, swatches and splats. File names say which.
- **Spilling Hazard**: large photos, including ballpoint and the backs of pages.
- **Wet ink on paper**: three photos, found by searching `samples.csv` for `ink-droplets-paper`, `Penmanship-leaky-pen` and `2018-03-18-17-48-30`.
- **Inky Inspirations**: extreme close-ups of ink on paper fibres, with edges, sheen and shimmer. Small files, about 100 KB each.
- **The Pen Addict**: the widest mix of pens, including highlighter strokes.

## Left out
- **JetPens, Unsharpen**: both block AI crawlers and answered with a bot check. Not worked around; look at them by hand.
- **About 1,000 pictures** could not be fetched or read. The Pen Addict has 430 of them, mostly on TypePad, which no longer serves them.

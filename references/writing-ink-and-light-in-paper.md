# Writing with ink, light inside paper, and filtering bumps

Three papers Alex downloaded on 7 December, to fill gaps listed in [research-ideas.md](research-ideas.md). Kim and Happel read in full, without studying the figures; LEAN mapping read up to its results.

## Kim and others 2011, Hydrodynamics of writing with ink
`papers/films/kim-2011-writing-with-ink.pdf`. A tube "pen" on a surface of tiny pillars, checked against one modern fountain pen on rice paper.

| Measured or estimated | Value |
|---|---|
| Surface tension, the fountain pen ink | 63 mN/m |
| Viscosity, same ink, at 100 per second | 3.8 mPa·s. It thickens slightly when sheared faster |
| Nib opening | 0.1 mm |
| Line on rice paper at 5 mm/s | 0.7 mm wide (theory 0.82) |
| Blot on rice paper after about 2 s | 1.3 mm radius (theory 3.0; they blame swelling) |

- **A blot grows with the square root of time**, at about 0.85 mm²/s on rice paper (derived: radius² ÷ time). Our `feathering` slider gives 0.6 at most, so the top of its range is plausible for unsized paper.
- **Line width is a fixed part plus a part that falls as 1 ÷ pen speed.** The fixed part is how far the pen itself wets. Use this to check our lines at several speeds.
- **Limits:** rice paper has no sizing, unlike writing paper. 5 mm/s is slow handwriting. They ignore drying.

### What it means for our film (derived, `checks/film_kept_level.py`)
Using those two ink values in the standard thin-film formula, surface tension levels a 0.45 mm line in:

| Film depth | 40 µm | 20 µm | 10 µm | 5 µm | 2 µm | 1 µm |
|---|---|---|---|---|---|---|
| Seconds | 0.0001 | 0.0006 | 0.005 | 0.04 | 0.6 | 5 |

So for nearly all its wet life, a real film is already one smooth arc. Ours is thousands of times too slow, and is also limited by a cap that depends on cell size. Taking smaller steps would not be enough: the shape should be **solved for**, not flowed towards.

If the arc is kept and the outline stays put, whatever the edges lose must be replaced from inside. That flow follows from keeping the volume, and it carries the dye. Dye left in a line, by tenths of the half width:

| Ink that soaks in, rest dries | Middle | Half way | 8th tenth | 9th | Edge |
|---|---|---|---|---|---|
| All | 1.01 | 1.00 | 0.99 | 0.99 | 0.98 |
| 75% | 0.93 | 0.94 | 1.01 | 1.09 | 1.30 |
| 50% | 0.82 | 0.85 | 1.00 | 1.18 | 1.89 |
| None | 0.43 | 0.43 | 0.45 | 0.50 | 6.02 |

- **Flat inside with a thin dark rim**, as in the scans, with no separate ring rule.
- **Nearly the same on coarse and fine grids**: at 50% and above, 10 and 40 cells differ by under 5%.
- **Two physical settings replace the ring slider:** the share that soaks in (paper, and ink), and how fast dye spreads in the liquid (ink). With our present 0.01 mm²/s the rim nearly vanishes; small dye molecules are nearer 0.0004 (general knowledge).
- **Not covered:** tone steps along the stroke, corners, crossings, rough paper, or the last moments when the film breaks up. It assumes even loss everywhere. It is a cross-section, not a render.

## Happel and others 2010, light scatter in printing papers
`papers/paper/happel-2010-light-in-paper.pdf`. Edge of a shadow photographed on three papers.
- **Shape of the blur:** `1 ÷ (1 + (r/σ)²)` fitted well on all three papers, an exponential less well, a Gaussian worst. Real light spreads with a longer faint tail than an exponential. Ours samples exponential distances.
- Uncoated office-type paper (80 g/m²) spreads light further than coated, and almost equally in all directions.
- **No distances in mm**: results are in camera pixels, with no scale given. So our `scatter` range is still unmeasured.
- Counting the spread brought predicted colours of printed dots from about 3 units of error to about 1.

## Olano and Baker 2010, LEAN mapping
`papers/appearance/olano-baker-2010-lean-mapping.pdf`. Confirms idea 8. Store the slopes and their squares (five numbers) and let mipmaps average them. Mean of squares minus square of mean is the hidden bumpiness; add it to the surface's own roughness. One extra texture read. Lined-up fibres then stretch highlights by themselves.

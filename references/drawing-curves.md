# Making any curve look drawn by hand

7 December 2026. Research only. **[R]** read in the source. **[S]** from a search summary. **[I]** my inference.

## What the sources say

| Source | Method | What it supports |
|---|---|---|
| [Berio, Leymarie and Plamondon 2018](https://eprints-gro.gold.ac.uk/23409/1/eg-2018-short-lognormal.pdf), read in full | A curve is a short list of targets near its sharpest bends. Each stroke is a circular arc between two targets, with a lognormal speed curve. Position is the vector sum of the strokes, so the pen passes near targets, not through them. More overlap gives rounder bends [R] | Variation comes from changing the movement, not from bending the finished line [R]. No amounts, and no test with people [R] |
| [Berio and others 2025](https://arxiv.org/html/2507.03166), read in full, without figures | The same strokes, adjusted by an optimiser until they match a picture, for a drawing robot [R] | How to fit strokes to a given shape. No random variation. Naturalness left for future work [R] |
| [AlMeraj and others 2009](https://tobias.isenberg.cc/personal/papers/Meraj_2009_AMU.pdf), main sections read | 12 people drew straight pencil lines up to 25 cm between marked ends. Copied with a smooth minimum-jerk movement, plus a random sideways shift of up to 5 pixels at a few points [R] | **The only figure from a real pencil:** about ±1.25 mm, taking their 200 pixels as 5 cm [I]. Chosen by eye, the same at every length [R]. Direction made no visible difference [R] |
| [Leiva and others 2020](https://arxiv.org/abs/2010.13231), partly read | Software judging real against lognormal writing [R] | 68 to 75% right from pictures in one set; 87 to 97% from speed, over four sets. Generated speed was too smooth [R] |

**Do not quote AlMeraj as proof that the path fools people.** Their pictures were often taken as real (42% of all answers were wrong), but the generated ones followed real drawings' paths. So it tested pencil texture, not path [R].

## Against our hand (`src/aimed-strokes.js`)

- **Same idea as Berio 2018:** targets at bends, overlapping lognormal strokes, added as vectors. Ours keeps the given curve's shape between targets instead of an arc, so it can follow any curve [I].
- **Ours alone, with no source:** the misses, how much of a miss is kept, the bows and the overrun. They were sized from Quick, Draw!, which is mouse, trackpad and finger.
- **Underlines look about right.** Half of shifts drawn evenly from ±1.25 mm are under 0.6 mm. Our median bow on a 55 mm line at looseness 1 is 0.7 mm [I]. The two measures are not quite the same.
- **Long lines may stray too much.** Our errors grow with length; AlMeraj's do not [I].
- **Our stroke timing already varies, but not the overlap's effect at looseness 0**, where the path is fixed.
- **Speed is probably too smooth**, as in all lognormal models. This would show in the animation, not the dry line [I].

## Published amounts (`pen-56`)

Leiva, Martín-Albo and Plamondon, [2015](https://luis.leiva.name/web/docs/papers/g3-tist15-preprint.pdf) and [2017](https://luis.leiva.name/web/docs/papers/slm-gestures-iwc17-preprint.pdf), preprints read by a helper. They fit lognormal strokes to recorded gestures, then add noise.

- **Noise in 2017, uniform, for each stroke [R]:** size ±0.15, start and end angles ±0.06, mu and sigma ±0.1, start time ±0.005. Units are not stated. The values come from [signatures by 400 people](https://biometrics.eps.uam.es/fierrez/files/2012_SSiGGe_PR_Galbally_PART-II_PublishedOnLine.pdf), not drawn shapes.
- **236 people could not tell them apart:** 49.65% right, with up to 4 seconds a gesture [R]. But each was a real gesture plus noise, so this does not show that the amounts are right [I].

Against ours at looseness 1, as a share of stroke length. All [I], taking angles as radians:

| Ours | Published equivalent | Verdict |
|---|---|---|
| `MISSES_ACROSS`, 2.1% | 2.5% | Supported |
| `BOW`, 1.9% | 0.6% | Ours is about 3 times bigger. Ours matches Quick, Draw! lines, and a long line may be several of their strokes, so measure pen lines before changing it |
| `MISSES_ALONG`, 2.9% | 8.7%, only if size is a fraction | Unclear |
| `KEPT_MISS`, 0.4 | 1: nothing corrects a miss | A different model, not evidence |
| `CLOSING_*`, `S_SHAPE` | None | No source |

## inkField's recordings

Missed in the first reading. [Its gallery](https://github.com/ileivoivm/inkField/tree/main/gallery/recordings) has 77 paintings stored as strokes: time, x and y, and sometimes pressure [R].

- 40 of the 77 have pen pressure, 39 of them by one artist [R]. Most have a sample every 17 ms, to the nearest pixel.
- **Trap:** some brushes shift each saved position at random. Those strokes are marked by `pathRotation` and left out here. Positions are not smoothed; pressure is the median of three readings [R].
- **No good for** how far a hand strays, because nobody knows what curve was intended [I].
- Copyright stays with each painter [R]. Measure only; do not copy into the project.
- **Look:** four of its pictures show broad, broken brush and blotted ink. Striking, but not fountain pen [I]. The live demo would not open in the built-in browser, so it has not been seen moving.

### Their strokes against ours (`pen-58`)

`checks/recorded_strokes.py`: 1,028 strokes from 29 paintings with pressure, nearly all by one artist painting freely. Our pen, with default settings, ran along the same curves and was sampled the same way. Medians over paintings, with the middle half of theirs in brackets.

| | Theirs | Ours |
|---|---|---|
| Speed spread ÷ mean, without stroke ends | 0.59 (0.56 to 0.66) | **0.74** |
| Speed change at 4 to 8 times a second | 0.37 (0.33 to 0.43) | **0.47** |
| Same, 14 to 25 times a second | 0.049 (0.033 to 0.056) | 0.024, or 0.045 if samples are up to 4 ms early or late |
| Speed grows with bend radius to the power | 0.37 (0.35 to 0.39) | 0.39 |
| Time for pressure to reach 80% after landing | 150 ms (133 to 175) | **33 ms** |
| Pressure against moving down (correlation) | −0.05 (−0.14 to 0.02) | **0.64** |
| Pressure against speed | 0.04 (0.01 to 0.14) | −0.06 |
| Pressure against time within a stroke | 0.34 (0.14 to 0.43) | −0.03 |

- **Our speed is not too smooth here; it pulses too much**, speeding up and slowing down too strongly from bend to bend. The finest roughness could be sampling error alone. This goes against the guess above from Leiva 2020, which was about writing.
- **Slowing at bends is right**, without any rule for it.
- **In drawing, this artist does not press harder on downstrokes.** Pressure builds through the stroke. Our downstroke rule won a blind test for writing, so it may belong to writing only [I].
- Looseness 0.8 changes none of this much. The size of a pixel is a guess (0.19 mm); 0.12 and 0.28 give the same answers for every point above.
- **Limits:** one artist, a tablet, broad brushes, pressure in device units. Nothing here is a fountain pen.

## Still missing

- **How far people stray from a circle, ring or box with a pen on paper.** One search found none for how circles close. Collecting our own is ruled out, so look for existing stylus recordings (`pen-54`).

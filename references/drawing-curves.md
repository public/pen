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

## Against our hand (`src/hand/aimed-strokes.js`)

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
| `BOW`, 1.9% | 0.6% | Ours is about 3 times bigger. Ours matches Quick, Draw! lines, and a long line may be several of their strokes, so the stylus lines below are the better guide: **keep it** |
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

## Existing recordings of pen-drawn shapes (`pen-54`)

Found by a helper from papers, listings and one example file. $1 and MMG are now in `data/stylus-gestures/` (not in git) and measured below.

| Set | What it holds | Terms | Watch out |
|---|---|---|---|
| **[$1 gestures](https://depts.washington.edu/acelab/proj/dollar/index.html)**, [4.8 MB](https://depts.washington.edu/acelab/proj/dollar/xml.zip). **First choice** | 10 people, stylus on a Pocket PC. 300 circles, 300 rectangles, also arrows and triangles, at careful, normal and fast pace, with times [R] | New BSD for the "software"; data not named [R] | Whole pixels of about 0.24 mm [I], so no fine wobble. Small, slippery screen |
| **[MMG](https://depts.washington.edu/acelab/proj/dollar/ndollar.html)**, [8.3 MB](https://depts.washington.edu/acelab/proj/dollar/mmg.zip). **Second, for lines** | 20 people, half stylus and half finger, three paces. Includes a line [R] | "Publicly available for use in gesture recognition or gesture interaction work"; cite Anthony and Wobbrock 2012 [R] | No circle or box. Millimetres worked out from the screen size [I] |
| [Florence circles](https://pmc.ncbi.nlm.nih.gov/articles/PMC7838719/), 2.4 MB | 125 adults, one free and one traced circle each [R] | Article CC BY-NC-ND [R] | About 15 s a circle, arm unsupported, watching a monitor: a slow, awkward case |
| Czech [automata](http://cmp.felk.cvut.cz/~breslmar/finite_automata/) and [flowcharts](http://cmp.felk.cvut.cz/~breslmar/flowcharts/), 35 MB | About 25 people each, tablet PC: labelled circles, boxes and arrows, with pressure [R] | "Free to download", no licence seen [R] | Ovals and curved arrows may be meant |
| [EMOTHAW](https://www.psicologia.unicampania.it/the-lab/our-activities) | The only one confirmed as ink on paper: pentagons, house, clock, loops [R] | Request form, non-commercial research [R] | Alex would have to request it |

**Published figures**
- **Closing gap: 2.0 mm with a pen, 2.4 mm with a finger**, 15 people at writing speed. Both together: 1.8, 2.2 and 2.6 mm for shapes 1.5, 3 and 4.5 cm across ([Tu 2012](https://research.google/pubs/a-comparative-evaluation-of-finger-and-pen-stroke-gestures/)) [R]. Six closed shapes, mostly with corners.
- **So errors grow much more slowly than size.** Ours grow in proportion. This agrees with the pencil lines above, and supports `pen-55`.
- **A pen was only 10 to 15% more accurate** than a mouse or finger when tracing odd shapes, 12 people ([Zabramski 2013](https://vvise.iat.sfu.ca/user/data/papers/shapeeffect.pdf)) [R]. So Quick, Draw! may not be far out because of the device [I].

### Stylus shapes against ours

`../visual-tests/measure-stylus-shapes.py`. People: the median of each person's median, at careful, normal and fast pace. Ours: 200 drawings at the same size, put through the same pixels.

| | People: careful, normal, fast | Ours at 0.8 | Ours at 1 |
|---|---|---|---|
| **Line, about 3 cm:** bow ÷ length | 0.010, 0.010, 0.017 | 0.011 | 0.013 |
| Line: S shape ÷ length | 0.005, 0.005, 0.006 | 0.003 | 0.004 |
| **Circle, about 2.4 cm:** long ÷ short axis | 1.17, 1.18, 1.27 | 1.13 | 1.16 |
| Circle: lumpiness, waves 3 to 5 | 0.038, 0.042, 0.055 | **0.020** | **0.023** |
| Circle: distance between its ends | 3.4, 3.6, 3.6 mm | **1.7 mm** | 2.0 mm |
| Circle: degrees past the start (minus is a gap) | −13, −15, −7 | **+5** | +6 |
| **Box, about 3 cm:** corners off square | 5.4, 5.3, 5.9° | **1.2°** | 1.6° |
| Box: bow of its sides ÷ length | 0.021, 0.015, 0.030 | 0.011 | 0.013 |
| Box: distance between its ends | 3.4, 3.3, 3.0 mm | **1.2 mm** | 1.5 mm |

- **Our lines are right. Our circles and boxes are too neat** at this size.
- **Lumpiness is about half of people's** here and in Quick, Draw!, so it is not only the device.
- **People here usually stopped short of closing a circle.** In Quick, Draw! they usually ran past. So both happen, and ours should do both more often.
- **Pace changes roundness and bow**, but hardly changes how well shapes close or how square they are.
- A finger did not bow lines more than a stylus.
- **Limits:** 11 people for circles and boxes, 10 for stylus lines, on slippery screens. The Pocket PC's was 3 inches tall. Ink on paper may be neater. Lines drawn fast were often refused (33 of 100), mostly for being short, bent or too thinly sampled.

### Speed in 11 people

`checks/stylus_speed.py` and `checks/stylus_clean_circles.py`: $1 gestures against our pen on the same curves (looseness 0), taking as long as theirs. Speed spread ÷ mean over the middle 70% of each stroke's length.

| | People: careful, normal, fast | Ours, fluency 0.42 (default) | 0.55 | 0.65 |
|---|---|---|---|---|
| Circles, ours on a perfect one | 0.15, 0.12, 0.15 | **0.45, 0.40, 0.31** | | 0.14, 0.12, 0.08 |
| Smooth shapes | 0.25, 0.30, 0.35 | **0.51, 0.49, 0.44** | 0.34, 0.33, 0.41 | 0.22, 0.23, 0.36 |
| Shapes with corners | 0.57, 0.53, 0.52 | 0.65, 0.62, 0.58 | 0.58, 0.54, 0.51 | 0.51, 0.49, 0.48 |
| Share of time on the last 15%, smooth shapes | 0.16, 0.18, 0.15 | **0.26, 0.25, 0.22** | 0.27, 0.28, 0.24 | 0.29, 0.30, 0.25 |

- **Our pen pulses too much in drawings, mostly on smooth curves.** People go round a circle at nearly constant speed. Ours slows in the middle, where one planned stroke hands over to the next.
- **More overlap between strokes fixes it.** Fluency 0.55 to 0.65 suits these shapes. On inkField's strokes, 0.6 brings the spread without ends from 0.74 to 0.65 (theirs 0.59).
- **Our strokes also crawl to a stop, and fluency does not help.** People are still moving when they lift. inkField agrees, less strongly: 0.14 of the time on the last 15%, ours 0.18. Our speed curve runs to the end of its long tail before the pen lifts [I]. This could also put too much ink at stroke ends [I, not tested].
- **Trap:** counting stroke ends hides the effect of fluency, because the slow finish swamps it.
- **Limits:** drawings only. Writing has not been checked, and fluency changes it too. Waiting within about a pixel of either end is left out for both, because their screen did not report a pen standing still.

### Habit or chance?

`checks/stylus_habits.py`. Habit is the part of the variation that comes from differences between people: 1 means a person makes the same error every time, 0 means it is all chance. The last column is how well a person's average error at one pace predicts theirs at another (correlation).

| | Habit: careful, normal, fast | Across paces |
|---|---|---|
| Circle: stops short or runs past the start | 0.85, 0.91, 0.85 | 0.94 |
| Circle: how oval, and which way | 0.64, 0.70, 0.72 | 0.65 |
| Circle: 3 lumps a turn | 0.51, 0.47, 0.46 | 0.59 |
| Circle: 4 and 5 lumps a turn | 0.24 to 0.48 | 0.41, 0.33 |
| Box: where the end lands against the start | 0.73, 0.69, 0.65 | 0.89 |
| Box: tilt of level sides | 0.68, 0.76, 0.65 | 0.77 |
| Box: tilt of upright sides | 0.67, 0.69, 0.69 | 0.80 |
| Line: which way it bows | 0.24, 0.36, 0.26 | 0.71 |
| Line: tilt | 0.44, 0.46, 0.00 | 0.42 |

- **The big errors are mostly habit.** Someone who leaves circles open does so nearly every time, and flattens them the same way round.
- **The small ones are mostly chance:** fine lumps, and the bow of a line.
- **So marks on one page should share a hand.** Ours draws every error afresh for each mark, so two circles look like two people's [I].
- **No single slant explains it.** People who lean circles do not clearly lean boxes the same way (correlation −0.02, 0.23, 0.53 over 11 people). Habits seem to belong to each kind of shape.
- **Limits:** 11 people, 8 to 10 for lines, about 10 drawings each at each pace. Everyone copied the same example shapes, so some of what people share may come from those.

## Still missing

- Anything measured with ink on paper that we can simply download.
- How errors grow with size, beyond Tu 2012 and the pencil lines. The sizes in $1 and MMG hardly vary.

## What PenGPT's training data offers us (`pen-93`)

8 December 2026, from the data appendix of [its paper](https://github.com/greydanus/pengpt) (`paper/pengpt.tex`), read in full. Its own data is not released, but its sources are named.

- **Quick, Draw! is mostly poor drawings.** They kept 0.5% of 50 million. Kept drawings were rated 6.2 out of 10 by a model, random ones 3.9 [R]. We sized our misses from drawings whose only test was that the game recognised them, so ours may copy haste and not skill [I]. Checked below: their simple filters make no difference.
- **Two of their filters are easy to copy:** ink length between the 50th and 98th percentile of its class, and stroke count between the 25th and 99th [R]. Measuring careful and hasty drawings separately would say what looseness means [I].
- **DifferSketching is the one to look at first.** Its paper asks how differently people sketch the same 3D objects [R, title]. If the true outline of each object is known, it gives drawn line against intended line, which Quick, Draw! cannot [I]. Photo-Sketching, contours drawn from photos, may too [I]. Pen type, timing and terms not checked for either.
- **Order matters little to them:** in training, 15% of drawings each have two strokes swapped, a stroke reversed, or a loop started elsewhere [R].
- **No help with speed or force.** Points are evenly spaced, with no times [R].

For letters: most pen lifts were guessed by a tracing model, which "often lifts the pen where the writer did not". They joined strokes when the gap was short and lay on ink [R]. So the learned hands may still lift too often. Ours lift 0.66 to 0.82 times a letter, and `sam`, recorded on a trackpad, 0.57.

### Do better drawings have smaller errors?

`visual-tests/measure-filtered-shapes.py`, on recognised, single-stroke Quick, Draw! shapes. Middle drawing of each group, sizes as a share of the shape [R].

| | All | Pass both filters | Slowest quarter | Fastest quarter |
|---|---|---|---|---|
| Circle: lumps, 3 to 5 a turn | 0.050 | 0.048 | 0.048 | 0.050 |
| Circle: long side over short | 1.20 | 1.21 | 1.17 | 1.22 |
| Circle: runs past its start, degrees | 7.6 | 8.3 | 4.2 | 14.3 |
| Circle: gap where it closes | 0.057 | 0.053 | 0.037 | 0.099 |
| Line: bow | 0.014 | 0.014 | 0.012 | 0.016 |
| Square: bow of sides | 0.021 | 0.020 | 0.022 | 0.022 |
| Square: corners off square, degrees | 5.3 | 5.1 | 4.9 | 5.7 |
| Square: gap where it closes | 0.065 | 0.062 | 0.050 | 0.083 |

- **The two filters change almost nothing, so there is nothing to retune from them.** On one-stroke shapes the stroke filter removes nobody, and the ink filter mostly picks bigger drawings [I].
- **This does not support the guess above that our misses copy haste.** Their classifier and quality score, which did most of the choosing, were not tried.
- **Haste shows mainly in closing.** Fast circles close 2.7 times as badly as slow ones, and fast squares 1.7 times. Lumps hardly change. Our looseness scales every error together [I: a pace control might change closing more than the rest].
- **Limits:** mouse, trackpad or finger. Pace is compared between drawings, not within one person.

### Drawings of a known outline

Read on 8 December 2026. DifferSketching is now in `data/differsketching/` (not in git). Alex confirmed the playground is non-commercial; its terms also cover anything derived from it, so do not use a hand tuned from it in a product.

| | Intended line | Recorded | Terms |
|---|---|---|---|
| [DifferSketching](https://chufengxiao.github.io/DifferSketching/) | One checked tracing of each of 362 pictures, by 3 tracers. 10 people then sketched each picture | Surface Pro 4 and its pen. Path and pressure at each point, start and end time of each stroke | "non-commercial research purposes only", and no commercial use of derived data. 857 MB zip |
| [OpenSketch](https://repo-sam.inria.fr/d3/OpenSketch/) | 3D models of 12 objects, matched to sketches at a few marked points. Clean drawings made from each sketch too | Position, pressure and time at every point, for both the rough and the clean drawing | CC0. Strokes are 134 and 127 MB zips |
| [Photo-Sketching](https://www.cs.cmu.edu/~mengtial/proj/sketch) | The photo, over which people could trace | Strokes in order, no times found. Search summary only | CC BY-NC-SA, from a search summary |

- **They mostly measure another error.** DifferSketching's people sketched from a picture, so the gap to the tracing is mainly wrong proportions and placing [I]. Our hand already knows the outline and needs the small misses while following it.
- **The closest match to our problem is tracing:** OpenSketch's clean drawings over its sketches, or Photo-Sketching [I].
- **DifferSketching should give speed too.** In its two published samples, the first four strokes of each have a nearly steady number of points a second: 133 to 148 in one, 264 to 270 in the other [R]. So points are probably evenly spaced in time [I]. Positions are whole pixels on an 800-pixel canvas, too coarse for fine wobble.
- **Its authors measured small misses as we would:** they [fit a smooth curve to each stroke](https://github.com/chufengxiao/DifferSketching/blob/HEAD/sketch_synthesis/prepare_data/getCurveNoiseData.py) and take the distance from it [R]. That works on any curve, not only circles and lines, but a fitted curve is not the line the person meant [I].

### Sketched lines against ours

All 3,620 DifferSketching sketches have evenly timed points: about 133 or 266 a second [R]. Millimetres assume 0.19 mm a pixel [I].

**Straight edges**, `checks/sketched_edges.py`: 991 strokes about 45 mm long, by 42 people, from cubes, chairs and machine parts. Ours ran along a straight line between the same ends, taking as long as theirs, through the same pixels. Median of people's medians [R].

| | Novices | Professionals | Ours at 0.35 | Ours at 1 |
|---|---|---|---|---|
| Bow, % of length | 0.99 | 0.81 | 0.32 to 0.36 | 0.98 to 1.04 |
| S shape, % of length | 0.38 | 0.33 | 0.11 to 0.12 | 0.31 to 0.33 |
| **Wobble left after those, mm** | **0.098** | **0.069** | **0.013 to 0.016** | **0.018 to 0.022** |
| **Share of time on the last 15%** | **0.21** | **0.23** | **0.46** | **0.46** |

- **Looseness 1 is an ordinary person**, for bow and S. The default, 0.35, is about a third of that.
- **We lack a slow wobble.** People's lines wander 0.07 to 0.10 mm in waves mostly 12 to 60 mm long. Ours have a quarter of that or less at any looseness. Quick, Draw! agrees: what is left after bow and S is 0.3% of length there and under 0.1% in ours.
- **Slow lines also have shorter waves**, 6 to 12 mm, so the wobble may be steadier in time than in distance [I].
- **It is not mainly the screen.** Pen screens can make slow slanted lines wavy, but level and upright ones wobble nearly as much (0.082 mm against 0.099).
- **Our pen spends nearly half its time on the last 15% of a line; people spend about a fifth.** "Lift while moving" between 0.5 and 1 would match. At 0.5 it is about 0.30, at 1 about 0.14.
- **People were slower:** 34 mm/s for novices and 54 for professionals. Ours does about 150 at its usual pace on lines this long.
- **Limits:** a glass screen, not paper. Edges were kept only if nearly straight, so the largest bows are missing.

**Simple curves**, `checks/sketched_curves.py`: 3,342 strokes that bend one way. People stray 0.22 to 0.40% of length from the best cubic curve, ours 0.04 to 0.08% at 0.35 and 0.06 to 0.14% at 1 [R]. Part of that gap is that people did not all mean a cubic curve, so trust the straight edges more [I].

### One rule for bow, S and wobble

A line's sideways error as a sum of waves that fit its length, `size × sin(kπs)`, with `s` from 0 to 1 along it. Typical size in mm, same 991 edges [R]:

| Wave | 1 (bow) | 2 (S) | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| People | 0.618 | 0.215 | 0.130 | 0.080 | 0.059 | 0.039 | 0.032 | 0.026 |
| Ours at 1, bow and S only | 0.685 | 0.192 | 0.018 | 0.013 | 0.011 | 0.009 | 0.008 | 0.007 |
| Ours at 1, with the rule | 0.657 | 0.264 | 0.141 | 0.089 | 0.069 | 0.048 | 0.033 | 0.028 |

- **Size falls as the wave number to the power 1.53**, within 9% for every wave. The slowest third of lines give 1.34 and the fastest 1.77, so slow lines have more fine waves.
- **In `src/hand/aimed-strokes.js`** the rule replaces the separate bow and S, for each stroke of any curve. Pace changes the power. Ours treats pace 1 as an ordinary person's, although our pen is faster in mm/s [I].
- **Limits:** people's waves are not fully independent (correlation up to 0.54); ours are. Fitted on straight lines only. Circles hardly change.
- **Errors may grow faster with length than ours:** the first wave is 0.50 mm on edges of 30 to 45 mm and 0.98 on 60 to 120 [R]. Ours grow slowly beyond 30 mm, after Tu 2012 and AlMeraj 2009. Not changed.

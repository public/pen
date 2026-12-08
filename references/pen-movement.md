# How a hand moves and presses a pen

7 December 2026. Research only: no code changed, no renders run, no datasets downloaded. Our code is described as it was that day.

**Later corrections** to the data sets and angle units are in [handwriting-data.md](handwriting-data.md).

**How sure is each claim?**
- **[R]** read in the source, or in our own code, notes and measurements.
- **[S]** taken from an abstract, a search summary, or an automatic summary of a page. Check before relying on it.
- **[I]** my own inference or arithmetic. Table cells giving reasons, verdicts or advice are [I] unless marked.

## Summary

1. **Force that follows height is not enough.** It is the best measured link between force and movement, but it is weak and differs hugely between writers: 3 of 16 show it clearly, 5 show none or the reverse [R].
2. **Our own scans count against height alone.** Arches are pale (−0.14), but free line ends at the top of letters are not (+0.04) [R]. Both are high up.
3. **The scans point to stroke direction too.** At the same middle height, lines rising to the right are paler (−0.03 against +0.04) and about 10% thinner than upright ones [R]. The first are mostly upstrokes and the second mostly downstrokes [I].
4. **Three causes are still open:** flow or force that remembers the last stroke's direction, force that follows height, and a real hand being faster round arches than round bowls.
5. **Our renders cannot show any of them yet.** Our downstroke term fades to nothing at the top and bottom of a letter, because vertical speed is zero there. Force hardly changes tone in our code. Slow turns get more ink, at tops and bottoms alike [I, from the code].

**The scans are all from one blog.** The 193 sheets cover 58 inks, all from Mountain of Ink, with the same words on each paper [R]. They are probably one person's hand [I]. They tell us about many inks, but not about how writers differ.

## What to change, in order of effect at reading size

| # | Change | Why | Sure? |
|---|---|---|---|
| 1 | **Make ink depend less on speed.** Finish fitting `feedSpeed` (`pen-42`) | Probably why our tops are dark. Our notes say real ink varies about 1.5x with speed and ours 3.2x [R] | Fair. Check it: render at constant speed and see whether the dark tops go. An older note says film depth hardly follows speed |
| 2 | **Give the downstroke term a short memory, and let it change ink depth** | Fits arches, bowls, top ends and mid-height lines together. Speed might too, but nobody has measured it | Fits the scans. No outside measurement found |
| 3 | **Add a height term to force**, with its strength as a setting per writer | Measured in some writers | Good for the form, weak for the size. Keep it small |
| 4 | **Let force drift up through a word** | Measured: about +7% a second in cursive [R] | Fair. One word, arm clamped, no lifts |
| 5 | **Make repeats of a word less alike in force** | Ours are about 93% the same. Real ones correlate at 0.45 [R] | Fair. Part of the 0.45 is timing, not force |
| 6 | **Give a mouse the same force model** | It writes at constant force today [R] | Sensible default, not measured |

Do not add tilt changes, barrel rotation, or force that follows speed. Nothing found supports them.

### What the scans already say

Medians over the 193 sheets, read from `visual-tests/library-pooling.json` [R]. Tone is log density: −0.14 is about 13% paler.

| Measured | Value | What it means |
|---|---|---|
| Arches, away from line ends | −0.14 | Pale |
| Bowls, away from line ends | +0.05 | Slightly dark |
| Free ends at the top | +0.04 | Against height alone. But a landing pen may pool ink and hide paleness |
| Free ends at the bottom | +0.09 | Dark, as expected where a pen stops |
| Mid-height: upright, and rising lines | +0.04, −0.03 | Direction matters. Broad nibs could also do this |
| Lower half against upper half of one level line | −0.04 | Ink does **not** run downhill |
| Tone by height, at equal line width | −0.08 at the top to +0.10 at the bottom | Width alone does not explain tone |

### Tests that would separate the causes

| Test | Memory of direction | Height | Speed |
|---|---|---|---|
| Arches reached by an upstroke (n, m, h) against tops drawn sideways (c, a, o), leaving out the first millimetre | Only n, m, h pale | Both pale | Depends on bend |
| Tall letters against short ones | About the same | Taller is paler | About the same |
| Bend radius of arches against bowls in the scans. Wider usually means faster | No link | No link | Arches wider |
| Narrow round nibs only, mid-height lines | Upstrokes still pale | No difference | Depends on speed |

## Recommended force model

```
u(t)  = clamp((y − baseline) / xHeight − 0.5, −1, 1.5)     0 at mid x-height, +0.5 at its top
d(t)  = −(vertical speed / 60 mm/s), clamped to −1..1       our downstroke term, as now
m(t)  : dm/dt = (d − m) / τ                                 the same with a short memory
f(t)  = 1 − k·u + a·m + drift·(t − T/2) + habit(t) + mood(t)
force = base · max(0.2, f) · landing ramp · lifting ramp
```

`t` runs from the start of the word and `T` is how long the word takes. Use the planned path's own `y`, before slant and line slope tilt it.

| Value | Start with | Range | Where it comes from |
|---|---|---|---|
| `base` | 1.0 N | 0.56 to 2.1 N between writers | Mean 110 g, writers' means 57 to 212 g [R]. Map 1 N to our 0.5 [I] |
| `k`, height | 0.1 | −0.1 to 0.25 for most writers | Worked out from tables 4a and 4b [I] |
| `k`, strongly coupled writer | 0.4 | 0.35 to 0.5 | The same tables, the three most coupled writers [I] |
| `a`, direction | 0.15 | 0.1 to 0.3 | About today's value (0.14) [R]. **No measured source** |
| `τ`, memory | 0.05 s | 0.02 to 0.1 | About half a stroke. **Guess** |
| `drift` | 0.07 per second, at most ±0.16 in all | 0 to 0.07 | +8 g a second on a mean of 110 g [R], as a ratio [I] |
| `habit` + `mood`, standard deviation | 0.17 in all | 0.1 to 0.3 | Force varies by 12 to 35% of its mean within a word, median 20% [R, ratio I] |
| Share that repeats (`habit`) | about 70% of the variance | 45 to 90% | Inside one letter, force repeats at 0.48 and height at 0.68. 0.48 ÷ 0.68 ≈ 0.7 [I] |
| Speed of the noise | 2 to 5 Hz | | Force changes at the same rate as the strokes [R] |
| Landing and lifting ramps | keep 35 and 30 ms | | **No source found** |

**Force or flow?** `a·m` may really be ink flow, not the hand. The page looks much the same either way, so one term can stand for both [I].

**What memory does [I].** At 5 up-and-down cycles a second with `τ` = 0.05 s, the remembered value at an arch is about −0.45 of its peak, and +0.45 at a bowl. So `a` = 0.15 gives about −7% and +7% there. With `k` = 0.1, arches get about −12% and bowls +12%.

**How `k` was worked out [I].** For height moving like a sine wave over one x-height, `k` = −(correlation) × (variation ÷ mean) ÷ 0.354. That gives a mean of 0.11 for the whole word and 0.09 inside one "a". The word figure includes tall letters, so it is rough. A writer's mean force also differs oddly between the two tables (writer 1: 57 g and 154 g), so trust the range, not any one writer.

**Height alone in our nib [I].** At `flex` 0.4 and force 0.5, in the middle of the top eighth:

| | Force | Width | Scans |
|---|---|---|---|
| `k` = 0.1 | −4% | −2% | about −10% |
| `k` = 0.4 | −18% | −8% | about −10% |

**Ink depth from force [I, a starting guess, not physics].** Multiply `fullFilm` by `f` when `f` is below 1, and by `f^0.4` above it. The values above then give about −12% at arches and +5% at bowls, against −13% and +5% in the scans. The two sides differ because the scans do. This is tuned to the scans, so agreeing with them proves nothing. Do change 1 first, or speed will be counted twice. The stamp already carries force (`contact.y`), so this can live in `STEP_FRAGMENT`.

## What was measured

### Force (Schomaker and Plamondon 1990)
[Preprint](https://www.ai.rug.nl/~lambert/papers/pen-pressure.pdf), read in full. 16 right-handed students, a ballpoint with a force gauge, 105 Hz, the Dutch word "gestaakt" ten times in cursive. The arm was clamped and lifting the pen was not allowed. All [R] unless marked.

| Question | Answer |
|---|---|
| How hard? | Mean 110 g (1.08 N) in cursive |
| Up against down, arch against bowl | Not reported as such. Correlation of force with height: mean −0.19 over the word and −0.24 inside "a" [I, averaged from the tables]. Minus means lighter when higher |
| How much do writers differ? | From −0.70 to +0.21 over the word |
| Types of writer | 10 of 16: a personal force pattern that repeats, with a changing link to height. 2 of 16, and one calligrapher: a clear link to height. 4 of 16: noisy |
| Tied to speed or bend? | No. Shared variation with speed or turning rate never passed 0.3, in any task |
| Tied to finger or wrist movement? | At most 0.49 for straight finger strokes, 0.25 for wrist movement in cursive |
| Tied to downward speed? | **Not tested directly.** Their method cannot tell a link to height from a link to speed up or down [I] |
| Fixed lag? | A pilot with two people found none |
| Their conclusion | Force is mostly its own plan, learned with each letter, not a by-product of movement |

Averaged over all 16 writers, force through an "a" is nearly flat (their figure 10). That is the strongest evidence *against* one height rule for everybody.

### Other force findings
- Slower copying is slightly heavier: 181 g at 51 mm/s and 188 g at 35 mm/s, while tracing signatures ([Phillips 2000](https://jfde.org/index.php/jfde/article/download/257/129)) [R]. That is 4%, between whole trials, not inside letters.
- Adults on a digitising tablet: about 1.4 to 1.7 N ([van Drempt thesis](https://ses.library.usyd.edu.au/bitstream/handle/2123/6623/NA_van_Drempt_2010_Thesis.pdf)) [S]. It is also said to describe younger writers as lighter on upstrokes, without numbers [S].
- Writers seem to adjust overall force a little to keep the pen steady as speed changes ([Wann and Nimmo-Smith 1991](https://www.mrc-cbu.cam.ac.uk/bibliography/articles/2502), 11 adults) [S].
- **Cursive, print and capitals:** on a tablet, 18 adults pressed almost the same for capitals (0.359) and cursive words (0.373), with no unit ([2023 study](https://www.mdpi.com/2227-9067/10/4/748)) [S]. Nothing found on force *inside* print or capital letters.
- **Stroke starts and ends:** nothing measured was found.

### Speed
- The same 18 adults: 85 mm/s for capitals, 70 for cursive words [S]. The table was hard to read automatically.
- Adult cursive runs at 8 to 12 strokes a second [R, Schomaker].
- Speed falls where the line bends, roughly as the cube root of the radius. Wann 1988 found that the average fit is partly an artefact, and that lopsided speed curves depart from it [S]. Our lognormal strokes are lopsided, so do not force a power law on top [I].
- **Up against down, arch against bowl: no usable numbers for adults.** One study of 27 adults found that direction changed peak speed only, but not which way [S]. This keeps the speed cause open.

### Tilt and rotation
- Mean 50° to the paper. It varied by about 2.5° (4 people, sensor good to 3°, ballpoint, clamped arm) and seldom by more than 10° [R, Schomaker].
- Force along the pen and force into the paper correlated at 0.96 or more, so tilt hardly matters for force [R].
- The authors assume no barrel rotation in normal cursive [R]. I found no measurement of it.
- ±2.5° would change the length of the contact patch by about 4% [I]. That is no evidence for a tilt effect, rather than proof of none. Keep the angle fixed for now.

## Evidence for and against each cause

| Cause | For | Against | Verdict |
|---|---|---|---|
| **Direction, with a short memory** (force or flow) | Right sign at arches and bowls. Fits pale rising lines and top ends that are not pale | No outside measurement, only pen-shop and calligraphy advice [S]. Broad nibs could explain the rising lines | Best fit. Not proven |
| **Force following height** | Right sign. Measured in some writers [R]. Thins the line too | Nearly flat averaged over writers [R]. Top ends are not pale [R]. Ballpoint, not fountain pen | Plausible as a part |
| **Speed: arches faster than bowls** | Faster means thinner lines (`writing-ink-and-light-in-paper.md`). A hand may sweep arches and slow at the baseline | Not measured. Our planner slows equally at both, so it cannot show this | Open. Test bend radius |
| **Force following speed or bend** | Common in software | Weak link in every task measured [R] | Rejected |
| **Nib shape and angle** | Broad nibs thin some directions. Each sheet uses five nibs [R] | A nib at one angle draws the same width at a level top and a level bottom | Not the arch and bowl cause. May explain rising lines |
| **Pen tilt** | Linked to pen position [R] | About 2.5° in the one test found [R] | No evidence for it |
| **Stroke order and landings** | Many strokes land at the top | Top ends are not pale [R], and arches away from ends are | Not the cause |
| **Ink running downhill** | Upright lines get slightly darker downwards [R] | The lower half of a level line is slightly paler, not darker [R] | Rejected |
| **The ink itself** | Shading inks vary more | Seen over 58 inks and 4 papers [R] | Changes the strength, not the direction |

Before making any of this the default for every hand, measure the same things on the other blogs in `pen-blogs.md`.

## Data we could measure ourselves

No set passes every test. No pressure below is calibrated in newtons. Tablet pressure is not a straight line against force, so ratios in it are not force ratios [I].

| Data | Who and what | Rate | Channels | Licence and size | Falls short on |
|---|---|---|---|---|---|
| **[EMOTHAW](https://arxiv.org/abs/2202.12245)**, the closest fit | 129 people. Ink pen on real paper. Words in capitals, one cursive sentence [R] | 100 Hz [R] | Position, time, pressure, altitude, azimuth [R] | [On request, non-commercial research only](https://www.psicologia.unicampania.it/the-lab/our-activities) [S]. Size not given | Licence |
| **[BiosecurID](https://arxiv.org/abs/2111.03472)**, the most useful if we can get it | 400 people. Spanish text in lower case, 16 words in capitals, **and scans of the same ink** [R] | Not found | SVC format, 1,024 pressure levels [R] | Sister sets need a signed research licence [S] | Access unclear. Probably ballpoint |
| **[Korean smartpen](https://huggingface.co/datasets/jbaudanza/korean-handwriting-strokes)**, the easiest to get | One person, 39 hours, 3.9 million samples, on paper [S] | About 50 Hz [S] | Position, time, raw force 0 to 1,000, tilt, twist [S] | CC BY-SA 4.0 [S] | One writer, Korean letters, only 4 to 6 samples a stroke |
| [DiaGraMo](https://zenodo.org/records/18299327) | 276 children aged 8 to 12, 161 with dysgraphia [S] | 167 Hz [S] | Position, pressure, tilt [S] | CC BY 4.0, but files are marked restricted. Two sources give 1.4 and 78.7 GB [S] | Children, access |
| [SVC2004](https://cse.hkust.edu.hk/svc2004/download.html), task 2 | Signatures [S] | Not confirmed | Adds pressure and pen angle [S] | Research, not commercial [S] | Signatures, not writing |
| [POH-Db](https://github.com/SLTLabAUT/POH-Db) | Persian, written in a web page [S] | Not given | Pressure, tilt, twist, if the device had them [S] | AGPL-3.0 [S] | Mixed devices |
| [UCI spirals](https://archive.ics.uci.edu/dataset/395/parkinson+disease+spiral+drawings+using+digitized+graphics+tablet) | 62 people with Parkinson's, 15 without [S] | Not given | Not listed on the page | CC BY 4.0, 3.5 MB [S] | Spirals, not letters |

- **What to measure first:** speed at arches against bowls. It needs no pressure at all, so calibration does not matter.
- **Then:** force against height and against vertical speed, separately for arches reached by an upstroke, other tops, and bowls. Tilt against height. Force in the first and last 50 ms of each stroke, for the ramps we have no source for.
- **Dropped from search summaries [S]:** CASIA-OLHWDB (position only, 30 Hz), IAM-OnDB and BRUSH (no reliable source for pressure), OnHW (a motion-sensor pen), PaHaW (Parkinson's patients and controls, access terms not found), a 480 Hz set of 485 Japanese pupils (no sign that it is public).
- **Units trap:** the EMOTHAW paper scales altitude by 90/1023. [BDALab's reader](https://github.com/BDALab/handwriting-sample) (MIT) uses 90/900 for similar files [S]. Check which is right before using the angles.
- **Cheapest good data:** record a few people ourselves with a pressure stylus, and weigh the stylus on a kitchen scale to calibrate it [I].

## Live drawing with a mouse or stylus

**What we do now [R]:** Google's spring (`src/playground/springy-pen.js`), with its averaging of slow jitter, every pointer sample, and lines that run on to where the pointer let go. Pressure follows with a 22 ms time constant. Until 8 December 2026 it was a critically damped spring, stiffness 75 a second, called "ours" or "today" below.

| Idea | Who does it | For us |
|---|---|---|
| Smooth more when slow, less when fast | Krita's stabiliser [R], the 1€ filter [S], Clip Studio's "adjust by speed" [S] | **Only for jitter.** For tidying shapes, Elasticurves does the opposite: see "Curve fixing with a mouse" |
| Smooth pressure and tilt too | Krita, Hej Stylus [S] | Pressure: we do |
| A dead zone or pulled string, for sharp corners | Krita, Lazy Nezumi, Hej Stylus [S] | Optional. Good for lettering, feels unlike a pen |
| Finish the line when the pen lifts | Krita [S] | Check that a fast flick reaches the pointer |
| Tidy the line after it is drawn | Clip Studio [S] | No, once ink is down. But ink could wait a moment before it goes down: see below |
| A pressure curve per user | Clip Studio, Hej Stylus [S] | **Yes**, one curve, because pens differ |
| All pointer samples between frames (`getCoalescedEvents`) | A browser feature [I] | Done |

**1€ filter** ([code](https://github.com/casiez/OneEuroFilter), BSD) [S]: a low-pass filter whose cutoff rises with speed.
```
cutoff = minCutoff + beta · |smoothed speed|
alpha  = 1 / (1 + sampleRate / (2π · cutoff))
```
Its authors tune from 1 Hz and `beta` 0: lower `minCutoff` until slow lines stop shaking, then raise `beta` until fast lines stop lagging. The same idea fits our spring: raise its stiffness with speed, say from 50 to 150 a second [I].

**Invented pressure for a mouse.** [perfect-freehand](https://github.com/steveruizok/perfect-freehand) (MIT) makes fast lines light [S]:
```
s = min(1, distance / size);   pressure += (1 − s − pressure) · s · 0.275
```
It looks lively, but measured force does not follow speed, and our ink already reacts to speed. Use the model above instead [I]: direction works as it is. A mouse has no baseline, so take height against its own recent average: `dh/dt = vertical speed − h / 0.3 s`, then `u = h / letterSize`. Add `habit` and `mood` as for planned writing.

## Curve fixing with a mouse (`pen-103`)

8 December 2026. Two things built: Google's spring (`pen-104`), which we kept, and "Neaten lines" (`pen-105`), which we removed the same day.

**Two different problems, with opposite cures.** Jitter is a shaky line, worst when slow. Untidiness is a badly shaped line, worst when fast.

| Source | What it does | What it means for us |
|---|---|---|
| [Elasticurves](https://www.dgp.toronto.edu/~ravin/papers/uist2011_elasticurves.pdf) (2011), read except its appendix | The line grows a fixed share (half by default) of the way to the pointer at each time step, along an arc. Fast parts are smoothed, slow parts are followed exactly. A pause makes a sharp corner, and lifting finishes the line [R] | The closest match. People slow down where they want detail [R]. Six people tried it, three with a mouse; no measurements. One found the lag distracting [R]. Drawings, not handwriting |
| [Handwriting beautification](https://orenbochman.github.io/blog/reviews/2013/HandwritingBeautification/paper.pdf) (Zitnick 2013), read in full | Averages what you write with the same two or three letters you wrote earlier. No letter recognition [R] | The only one tested on handwriting: tidied writing preferred 72% of the time, the original 17% (8 judges, 13 writers, pen display) [R]. Most words had been written only 4 to 6 times [R]. Changes ink over the next 30 samples, two or three letters [R], which wet ink does not allow [I] |
| [Google's ink stroke modeler](https://github.com/google/ink-stroke-modeler) (Apache 2.0), README and main code read | A springy pen pulled along behind the pointer, plus jitter smoothing when slow [R] | Made for handwriting, and names the mouse as a case that "looks bad" [R]. Details below |
| [Krita](https://docs.krita.org/en/reference_manual/tools/freehand_brush.html) (GPL: ideas only), [smoothing code](https://github.com/KDE/krita/tree/master/libs/ui/tool) read | Three kinds of smoothing, the strongest with a dead zone [R] | Details below |

Still not read: Photoshop and Clip Studio manuals. Both refused or were missing.

### What our own code does

A rough check on made-up lines: a row of joined arches 3 mm tall, drawn at constant speed. Real hands slow at bends, so the losses below are probably too big [I].

| Letter height kept by the live spring | 20 mm/s | 40 mm/s | 80 mm/s |
|---|---|---|---|
| Stiffness 50 | 83% | 61% | 32% |
| **75, today** | **91%** | **76%** | **49%** |
| 150 | 97% | 90% | 76% |

- **Our spring already smooths more when fast**, and pays for it by flattening letters. A softer spring would look smoother and write worse.
- **Replay does not tidy anything.** The planned hand sets timing, then follows the line it is given. Wobble of 0.085 mm came out as 0.09 to 0.10.
- **Its bend finder is useful.** It found all 12 bends with 0.08 mm of wobble, and about 14 with 0.15 mm, so stronger wobble needs light smoothing first.
- **Fitting one smooth curve between bends keeps letters' height** (96% with no wobble), whatever the speed. This simple fit only cut the distance from the true line by 5 to 17%. It cannot know a badly placed bend was a mistake.
- **The cost is waiting.** A curve cannot be fitted until the next bend, about 0.14 s on a 4 mm stroke at our planner's pace [I].

### Inside Google's and Krita's code

**Google's stroke modeler** [R]. The example settings are in centimetres and seconds, according to its tests.
- **Spring:** pull 32400/11, drag 72. That is a lag of 24 ms against our 27, and it is less damped than ours (0.66, where ours is 1) [I].
- **Jitter:** averages the last 40 ms below 13 mm/s, and nothing above 14 mm/s.
- **"Loop contraction" is their name for our flattened letters.** The fix moves the result back towards the raw line, more when faster. It is off by default, "to preserve behavior for existing uses", but recommended. No tuned values are given.
- **At the end of a line** the spring runs on to the last point, halving its step whenever it would overshoot.
- **The gap to the pointer** is drawn as a prediction and redrawn on every input. What has been settled never changes, which suits wet ink [I].

**[Google Ink](https://github.com/google/ink) has since dropped it** for something simpler [R]: the average of 20 ms, looking both ways. The newest part stays "unstable" until enough input has arrived.

**Krita** [R]
- **Basic, the default:** smooth curves through the samples. No averaging.
- **Weighted:** averages backwards over *distance*, 50 screen pixels by default, because "time measurements are too unstable".
- **Stabiliser:** averages the last 50 samples, 1 ms apart by default. The manual says the number follows speed, but the code sets it only once, as the line starts.
- **Dead zone, 50 pixels, on by default with the stabiliser:** the line waits until the pointer leaves a circle. Waiting also clears the average, which is what makes sharp corners.
- **Drawing is spread out** over the next few milliseconds, so the line grows evenly and not in jumps.

### All of them on the same test lines

The same 3 mm arches, now slowing at bends as people do. Our own versions of each method, not their code. First figure: letter height kept. Second: wobble left, in mm, from about 0.06.

| | 20 mm/s | 40 mm/s | 80 mm/s |
|---|---|---|---|
| Ours today | 95%, 0.047 | 83%, 0.036 | 56%, 0.024 |
| **Google's spring** | 101%, 0.052 | **97%, 0.039** | 59%, 0.021 |
| Google's spring with loop fix, gentle | 101%, 0.052 | 98%, 0.040 | 62%, 0.023 |
| Google Ink, 20 ms both ways | 100%, 0.057 | 98%, 0.053 | 92%, 0.047 |
| Krita weighted, 2 mm | 93%, 0.051 | 93%, 0.053 | 95%, 0.056 |
| Krita stabiliser, 50 ms, no dead zone | 97%, 0.049 | 89%, 0.038 | 60%, 0.020 |

- **Google's spring beats ours at 40 mm/s**: nearly full height for almost the same smoothing. It is a change of two numbers.
- **At 80 mm/s it flattens letters almost as much as ours.** Only short windows or smoothing by distance keep height there, and they remove little wobble.
- **None of them fixes curves.** They remove shake. A badly shaped letter stays badly shaped.
- **Limits:** one made-up shape and size, and the loop fix's strength is our guess.

### More beautiful lines, not just smoother ones

**The Photoshop and Illustrator add-ons style a line's width, not its path.** Their only change to the path is smoothing, apart from rulers and Lazy Nezumi's scripts, whose examples are patterns. Changing a path's style exists only in research papers, as far as we found.

| Source | Path | Width |
|---|---|---|
| [Lazy Nezumi](https://lazynezumi.com/smoothing) (Windows, Photoshop and others) [R] | Pulled string, two averages, inertia. Also "Weighted": a brush with mass and drag, which its maker says proved popular for calligraphy. Its numbers were not seen | A [calligraphy script](https://lazynezumi.com/scripting) presses harder going down than up; its example uses 1.3 and 0.75. Weighted presses harder when faster |
| [InkFlow](https://docs.astutegraphics.com/inkflow/inkflow-overview/inkflow-tool) (Illustrator), read by a helper | Pulled string, 1 to 100 pixels | Slanted oval nib, "Thin Upstrokes" from 1 to 100% |
| [DynaDraw](https://graficaobscura.com/dyna/index.html) (1989) [R] | A heavy brush on a rubber band | Fixed nib angle. Thinner when faster, the opposite of Weighted |
| [HelpingHand](https://gfx.cs.princeton.edu/pubs/Lu_2012_HES/Lu_2012_HES.pdf) (Princeton and Adobe, 2012) [R] | Swaps parts of a finished line for similar parts of an artist's strokes, keeping its layout. About 150 strokes are enough | Can copy the artist's pressure and tilt, also while drawing |
| [Berio and others 2017](https://arxiv.org/abs/1710.01214) [R] | Keeps the bends and replaces how the pen moves between them, learned from as little as one example. Hours of training | Not covered |
| [Berio, Calinon and Leymarie 2017](https://calinon.ch/papers/Berio-GI2017.pdf) [R] | **The smoothest movement past a few loose targets. No training, about 3 ms.** Looser targets give rounder lines, and long thin ones pull the line in a direction | Thicker when slower |

- **We already have the width part:** broad, slanted and flexible nibs, and heavier downstrokes.
- **HelpingHand shows mouse-written words made neater, but only as pictures.** Its study asked whether copies of an artist's own writing passed as real. It can also turn one letter into another.
- **People like smooth lines.** In that study they picked the over-smoothed copy as the original more often than the real one (the real one was chosen 32% of the time).
- **Neither Berio paper tested this with people**, beyond five artists and designers who approved the second one's results. In the second, people place targets by clicking. Finding them in a drawn line is the first paper's step, and it can lose readability.
- **Not found:** [The Markov Pen](https://www.cg.tu-berlin.de/) (Lang and Alexa 2015). A news item says it picks the next bit of a style while you draw, from one short example. It sounds made for patterns along a path.

**Quick trial, two phrases, judged by eye by Claude only.** Our own letters with made-up mouse errors, 5 mm tall. Pictures and script: `references/papers/pen-movement/` (not in git).

- **Heavy brush:** removes shake, but kinks and lopsided bowls stay.
- **Smoothest movement past the bends our finder picks:** clearly better. Round bowls and flowing joins, and letters keep their shape. It used the whole line at once; live, it would have to run a bend or so behind [I].
- **The same, pulled to even heights and one slant:** tidier in "summer wine", but flat tops and broken letters in "hello alice". A simple rule is not enough.
- **A broad nib hides little.** It shows off a good path and clogs a bad one.

### "Neaten lines", built and removed

The code was `src/playground/neat-pen.js`, last in commit `9f782c4`.

- **How it worked:** ink trailed the pointer by 0.2 s. In that gap it found the least change in acceleration past where the pointer went, holding on tighter at sharp turns.
- **It removed bumps, not bad shapes.** Bumps up to 3 mm long nearly vanished, so shaky 5 mm writing looked a little rounder. A lumpy "o" 10 mm wide kept 95% of its lumps.
- **Why it went:** Alex saw only the delay. On a 15 mm "o" it moved the ink by 0.06 mm at most. Pictures: `references/papers/pen-movement/neaten-*.png` (not in git).
- **What real shape fixing would take:** redrawing whole curves between the main turns. That means trailing further behind, and could smooth away details the writer meant.

### Order of work

1. **Record real mouse writing first**, with times and every sample between frames. Everything above is made-up lines or other people's drawings.
2. **Compare on those recordings**, blind: today's spring, Google's spring, Elasticurves with arcs, and the smoothest movement past the bends.
3. **Build the winner live.** Ink follows a little behind the pointer, with a thin plain line across the gap. It catches up at a pause or a lift.
4. **Later, averaging with your own earlier letters.** Best evidence, most work. It fits Replay, or ink that waits for the end of a word.

## Turning a broad pen (`pen-108`)

8 December 2026. The Roman capitals example turns the pen along its strokes. In `src/hand/examples`, `x,y@20` turns it 20° anticlockwise from how it is usually held.

- **Usual angle:** about 30° for most Roman capitals ([course](https://www.lynda.com/Typography-tutorials/Creating-capitals-straight-diagonal-curved-sides/384738/572911-4.html)) [S].
- **Diagonals:** steeper, about 45° for v, w, x and y, and flatter, about 20°, for z ([guide](https://images.salsify.com/image/upload/s--yjchjK_a--/gfu1fvlwtwey923ggqye.pdf)) [S].
- **Ours, chosen by eye:** flat at the ends of stems, nearly upright at the ends of arms. No source found gives angles for finishing a stroke.
- **Speed:** turns peak near 930° a second even at pace 0.3. No measurements found, but that is probably too fast.

### Handbook rules for angle and pressure (`pen-109`)

Read in the originals, both out of copyright. Texts are in `references/papers/calligraphy-handbooks/` (not in git).

**Broad pen:** [Johnston, Writing & Illuminating, & Lettering, 1906](https://www.gutenberg.org/ebooks/47089) [R]. Rules without numbers; the detail is in its figures, not studied yet.

- Press as lightly as possible. Thick and thin come from direction alone (p. 63).
- Slant the pen for letters made mostly of diagonals, such as A, V and X, or they look heavy. Slant it further for the uprights of M and N (p. 241).
- Thin strokes need a finished end (p. 241). Finish the same parts of letters the same way (p. 244).
- Practised scribes also vary pressure slightly and move onto the corners of the nib (p. xxiv).

**Pointed pen:** [Payson, Dunton & Scribner, Manual of Penmanship, 1873](https://archive.org/details/paysonduntonscri00paysrich), pp. 38 to 41 [R].

- Pressing makes a thick line. It should grow and fade gradually, never suddenly.
- With a turn at the bottom, let go of all pressure before reaching it. With turns at both ends, press hardest in the middle.
- On ovals, press hardest where the curve is strongest.
- Most downstrokes stay fine. There is seldom more than one thick stroke in a capital.

**For us [I]:** our live pen already presses on downstrokes, from speed and direction, but cannot know a turn or an end is coming. Replay has the whole line, so it can follow all of these with no delay. None of them fixes a badly shaped letter.

### Calligraphy on your own lines (`pen-109`)

8 December 2026. A switch under **Yours**, with four sliders. The ink follows behind the pointer, smoother than you drew it and held by the handbooks.

- **Shape:** the line with the least change in bend that stays within 4% of the line's size of what you drew. Sharp corners stay.
- **Following:** the first version waited for the lift. It need not: ink kept 0.65 of the line's size behind looks almost the same. On test words the middle gap was 8 mm, and ink was done 0.13 s after the lift.
- **What made that work:** smoothing the recent part of the line again each time, then easing the pen onto the new plan. Fixing the plan to the ink already laid made it wobble after sharp turns.
- **Why this works where "Neaten lines" did not:** its leeway and its distance behind grow with the drawing, so it can move a lump in a large "o".
- **Flexible nib:** pressed only going down, heaviest in the middle, released before turns, lighter on short strokes. A stylus keeps its own pressure.
- **Broad nib:** even pressure. On straight diagonals it is 12 to 18° steeper, and 10° flatter for the middle of a z. Uprights start and end level, and level strokes end nearly upright. Curves keep the usual angle. The z has not been tested.
- **Ours, chosen by eye:** all the sizes and angles.
- **Not followed:** "most downstrokes stay fine", and steeper uprights in M and N, which would need to know the letter.
- **Tested on** strangers' lines from Quick, Draw! (CC BY 4.0), including words they wrote, and letters from MMG. Only judged by eye, and not yet by people who write calligraphy. No joined writing was tested.
- **Limits:** it cannot fix proportions, spacing or uneven letters. Shallow bends that were meant get rounded. A hook at the very start stays if the ink has begun before it can be told apart. Replay uses its own pressure and angle.

Scripts and pictures: `references/papers/pen-movement/calligraphy-pen/` (not in git).

### Calligraphy on written text (`pen-114`)

8 December 2026. The same switch, now also under **Write**.

- **What letters had:** PenGPT gives places and pen lifts only. Every hand pressed by one simple rule, heavier going down with a short delay, and the pen never turned. Only the calligraphy examples had angles of their own.
- **Now:** the rules above, with the whole line known in advance (`src/hand/calligraphic-line.js`). Down is measured along the slant, and a stem as tall as a small letter gets full weight.
- **Pointed nib:** thin upstrokes, weight in the stems, released before turns. Clearest on the built-in letters. Learned 1 stays thin, as its stems are shallow and sprawling.
- **Broad nib:** a smaller change. Even tone, and stems that end level. Joined letters are mostly curves, which keep the usual angle.
- **Weak spot:** the ends of diagonals, as in X and A, flare where the pen turns to finish them.
- **Guesses:** full weight at 0.8 letter heights, and a quarter of the usual wandering in pressure. Judged by eye on 4 of the 7 hands.

## What looks human, and what looks mechanical

- **Still pictures hide a lot, movement does not.** Classifiers told lognormal handwriting from real with at most about 75% accuracy from pictures, and about 95% from movement ([Leiva 2020](https://arxiv.org/abs/2010.13231)) [R]. Real speed curves are rougher than the model's [R]. This matters for our animation more than for the dry page [I].
- **Robot writing gives itself away** by even pressure, constant force at stroke starts and ends, and letters that match exactly when overlaid ([Dumitra 2019](https://onlinelibrary.wiley.com/doi/10.1111/1556-4029.13886), [writing-robot study](https://www.xsjs-cifs.com/EN/10.16467/j.1008-3650.2021.0012)) [S]. We already vary letters, so force and ends are the gap [I].
- **Believable variation comes from timing.** Martín-Albo 2014 changes each stroke's two lognormal timing values (μ and σ) by up to 15% and gets realistic words [R]. This lets stroke overlap change the *shape*. We fix the path first, so timing changes our ink but not our letters [I].
- **Force from speed is a common shortcut.** A 2026 renderer does it because its data has no pressure, and offers no force measurements in support ([paper](https://arxiv.org/abs/2608.03198)) [S]. Do not copy it as fact.

## The links, one line each

| Link | Result |
|---|---|
| [Expresii](https://www.expresii.com/) | Summary read. Brush and watercolour app by MoXi's author. Nothing on force or smoothing |
| [Expresii blog](https://www.expresii.com/blog.html) | First page and two posts read by a helper. Strokes made by AI or from SVG curves, with pressure and wetness along them. Nothing that changes what a user draws |
| [Virtual Chinese Brush](https://cse.hkust.edu.hk/VCB/) | Summary of the project page only. Bending brush hairs. Useful for a brush later, not for a nib |
| [Xu brush paper](https://www.uni-weimar.de/~caw/papers/xu_brush.pdf) | Sections 2 to 5 read. Brush hairs that bend and split. Nothing on how hands press. It learns each user's habit and corrects their input |
| [Lazy Nezumi](https://lazynezumi.com/) | Home, smoothing and scripting pages read. See "More beautiful lines" |
| [Hej Stylus](https://hej-stylus.com/) | **Address does not resolve.** Read a summary of [its older site](https://hejstylus.squarespace.com/features-in-detail): three position smoothers, pressure smoothing, pressure curves. No numbers |
| [Clip Studio](https://www.clipstudio.net/) | Summary read. Marketing page: stabiliser and tapered line ends. Details came from its help articles |
| [arXiv 2102.07459](https://arxiv.org/pdf/2102.07459) | Read. Minimum-jerk curves for 20 to 60 cm arm movements. Our pen-up travel already uses the same curve. Nothing on force |
| [UPV paper](https://riunet.upv.es/bitstreams/11bd6c15-9126-45e0-bcd8-6ae89e8e373b/download) | Method and results read. Martín-Albo 2014, lognormal words with ±15% timing noise. The minus sign was lost in extraction. No force |
| [PubMed 2974873](https://pubmed.ncbi.nlm.nih.gov/2974873/) | **Page blocked**; abstract read through Europe PMC. Wann 1988, speed and bend in drawn ellipses. No force |
| [vpype](https://github.com/abey79/vpype) | Summary read. MIT. Prepares plotter files. Has a "squiggles" shaky-hand filter. No force |
| [AxiDraw](https://github.com/evil-mad/axidraw) | Summary read, plus part of its [manual](https://axidraw.com/doc/py_api/). GPL-2.0, so ideas only. Sets speed, acceleration and pen height |
| [sketch_rnn](https://github.com/magenta/magenta/tree/main/magenta/models/sketch_rnn) | Summary read. Apache 2.0. Stores steps and pen lifts only: no time, no pressure. Not useful here |
| [arXiv 2211.11312](https://arxiv.org/abs/2211.11312) | **Irrelevant.** Attacks on software that recognises human actions from skeletons |

## Gaps

- **No measurement of speed or force at arches against bowls.** This is the question that matters most. "Anisotropic Kinematics of Upright Manuscript Handwriting" ([Springer](https://link.springer.com/chapter/10.1007/978-981-95-7155-0_23)) sounds close, but would not open.
- **No source measured force with a fountain pen**, or fountain pen ink against force or direction. The ink-depth exponents are only a fit to our scans.
- **Not read in full:** Wann and Nimmo-Smith 1991, the most relevant paper we lack (*Human Movement Science* 10, 223–246). The van Drempt thesis refused access. Franke's robot papers on ballpoint ink against force did not load. Also closed to us: a [2026 Nature Communications paper](https://www.nature.com/articles/s41467-026-70536-7) that recorded pen pressure, a [study of robot against natural writing](https://pmc.ncbi.nlm.nih.gov/articles/PMC13534941/), and most Europe PMC searches.
- **Nothing found** on force ramps at landing and lifting, barrel rotation, or force inside print and capital letters.
- The main force study is from 1990, with 16 students, one word and a clamped arm.

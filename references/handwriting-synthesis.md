# Can a model write better letters than ours?

7 December 2026. Research only: no code changed, no weights or data downloaded, no project run.

**How sure is each claim?**
- **[R]** read in the source, or in our own code.
- **[S]** taken from a README, project page or search summary.
- **[I]** my own inference. Verdicts and advice are [I] unless marked.

## Summary

1. **One model is worth a test: PenGPT.** It gives ordered strokes, joins letters, is a 5.8 MB file and already runs in a browser tab [R]. It has no timing or pressure [R], but our planner can add both [I].
2. **The older stroke models are not worth it.** Most copy one 2013 network (Graves), which predicts one small pen step at a time, with weights that are unlicensed or come from research-only data [R, S].
3. **Our clearest weakness is in the joins and repeats.** We have one skeleton per letter, and its start and end never depend on its neighbours [R]. We can fix that without a model. I have not seen our page rendered, so its visible effect is [I].
4. **inkField has nothing better for fountain pen ink.** Its licence allows study, not reuse [R].

## What we do today

[R], from `src/hand/letterforms.js`, `src/hand/handwriting.js` and `src/hand/pen-motion.js`.

- Neighbouring letters are put end to end, and one smooth curve runs through all their points.
- Most letters end near 0.2 of x-height; b, o, v and w end near 0.85. The next letter starts at its own fixed point. So in "oe" the pen drops from 0.85 to 0.35, and every a, d, g and q opens with the same corner.
- Size, stretch, rotation and height vary slightly and independently for each letter. Slant is constant. Every e is the same e, slightly bent.
- With joining on, the pen never lifts inside a run of lowercase letters.

## The models

| Source | Output | Time, pressure | Licence, last push | Verdict |
|---|---|---|---|---|
| [PenGPT](https://github.com/greydanus/pengpt) | Strokes [R] | Neither [R] | Repository Apache-2.0, Dec 2026 [R]. No separate terms found for weights or source data | **Test it** |
| [longhand](https://github.com/tmarkovski/longhand) | Strokes [R] | Assumes 8 ms a point; no pressure [R] | Own code MIT or Apache-2.0, Nov 2026. Both weight files descend from unlicensed work [R] | Skip the weights |
| [grzego](https://github.com/grzego/handwriting-generation) | Strokes [R] | Drops the data's timestamps; no pressure [R] | MIT code, 2018. 44.6 MB weights, trained on IAM-OnDB [R] | Skip: TensorFlow 1.2, data terms |
| [swechhachoudhary](https://github.com/swechhachoudhary/Handwriting-synthesis) | Strokes [R] | Neither [R] | MIT code, 2023. 15 MB weights [R] | Borrow: start from a user's own sample. Its noise is scaled wrongly (covariance, not its square root) [R] |
| [ritheshkumar95](https://github.com/ritheshkumar95/pytorch_handwriting_synthesis) | Strokes [R] | Neither [R] | **No licence**, 2019, no weights [R] | Skip |
| [DeepWriting](https://github.com/emreaksan/deepwriting), [paper](https://arxiv.org/abs/1801.08379) | Strokes [R] | Neither in the model [R] | MIT code, 2023 [R]. Data non-commercial [S] | Borrow: join or lift is decided per letter |
| [WordStylist](https://github.com/koninik/WordStylist) | **Pictures**, 64×256 [R] | Neither | MIT code, 2024, trained on IAM [R] | Skip: no pen path, 1,000-step diffusion |
| [alexhaslam.dev](https://alexhaslam.dev/projects/hand-writing-generation/) | **Pictures**, 28×28, one character [S] | Neither | No licence shown, Dec 2026 [S] | Skip |
| [HandFonted](https://github.com/reshamgaire/HandFonted) | **Font outlines** from a photo [R] | Neither | MIT, May 2026 [R] | Skip: one glyph per letter, no stroke order or joins |

IAM-OnDB, the data behind most Graves copies, is for non-commercial research only [S].

**Also seen, READMEs only [S], all skipped.** sjvasquez (origin of many copies, no licence); SDT, DiffInk and InkFormer (Chinese characters, data terms limit use); Decoupled Style Descriptors (non-commercial, model unavailable); Inkzi (non-commercial weights); X-rayLaser's toolkit (another Graves network); orpheus (a–z only); holograph (built on SDT, but its ideas on repeats are below).

### PenGPT in more detail

- **Size and speed:** 6.1 million parameters and 1,192 hands, from print to cursive. Its page is plain JavaScript plus a little WebAssembly. The author reports about 1 ms per token on a laptop [R].
- **How it draws:** steps on a grid of about 1/6 x-height, then smoothing [R]. Fine shape inside a small "e" may be lost [I].
- **Joins:** it reads one to three letters ahead while writing [R].
- **Stroke order is mostly a guess.** Most training words were traced from scans by another model [R]. Wrong directions would misplace our ink and force changes [I]. The one trackpad writer, 3,500 words, has recorded strokes [R].
- **Repeats:** it picks the most likely step by default [R]. In the author's Iliad sample, both "the"s look nearly the same [I]. A temperature setting adds variation, at a cost: a reader model got 75% of its most-likely words, 54% of fully random ones and 66% of real ones [R].
- **Quality, from two of the author's own pictures:** the Iliad line joins convincingly, but several messier cursive hands garble words [I].
- **Your own hand:** it can fit a style to a photo. Training on one writer takes about six minutes on a laptop [R].
- **Source data:** research collections, public archives and study notes from GitHub [R]. Check the terms before shipping.

## Ideas that need no model

| Idea | Where from | For us |
|---|---|---|
| The next letter shapes the join | PenGPT looks ahead [R]; DeepWriting says the previous letter matters [R] | Pick exit height and entry by letter pair |
| A repeat is a new drawing, not a bent copy | holograph redraws each one [S] | Two or three skeletons for common letters |
| Variation is shared by neighbours | PenGPT applies one slant and stretch change to a whole sequence in training [R]; holograph copies drift measured on real pages [S] | Slow drift for size, slant and spacing, with less independent noise |
| One writer mixes joined and unjoined letters | DeepWriting [R] | Lift at some pairs |

[UJI Pen Characters 2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) (CC BY 4.0, 60 writers, each character twice) could show how much repeats differ. It has no joins [S].

## inkField

[Repository](https://github.com/ileivoivm/inkField), active in December 2026. A brush painting tool with scrambled names in its code. All [R]; the last column is [I].

| Part | inkField | Ours | Better for a fountain pen |
|---|---|---|---|
| Spread (`feedback.frag` in `shader.js`) | Shift = (force map − 0.5) × force × 0.2 pixels. Keep the darker of the pixel and the shifted one, and repeat | `src/simulation/ink-simulation.js` moves ink with equal and opposite flows | Ours. Theirs grows dark areas without using up ink |
| Dark rims (same shader) | Sum brightness differences to four neighbours, threshold, darken, and mask with slow noise so only parts show | Drying carries dye to the edge | Ours. Their broken rims are worth checking against scans |
| Colour mixing (`encode.frag`) | Mix, multiply or darkest. "Spectral" mode: 38 bands, old^0.35 × new^0.65, then saturation × 1.2 | RGB absorbance, shown as `exp(-dye)` | Ours for one ink. Theirs may help when two colours mix |
| Width (`script.js`) | Base size − speed × 0.9 to 3. Pressure scales it by 0.7 + 0.4 × min(p / 0.7, 1) | Force and nib model | Ours. Measured force does not follow speed (`pen-movement.md`) |
| Input (`script.js`) | Brush follows the pointer on a damped spring. Pressure is the median of the last three samples | Planned path, or the pointer | Borrow the median |
| Wet look | I found no film depth, drying, shine or paper light | Wet film, reflections and relief in `src/renderer/scene-renderer.js` | Ours |

**Correction:** its gallery also holds recorded strokes, missed here. See [drawing-curves.md](drawing-curves.md).

It is better at dry brush, drawn as extra thin strokes beside the main one. Take ideas only, never code.

## Recommendations, ranked

Run test 2 first. It is nearly free, and a clear win would make 1, 3 and 4 much less useful.

| # | Change | At reading size | Effort | Risk | Cheapest test |
|---|---|---|---|---|---|
| 1 | **Joins chosen by letter pair** | Smoother "oe", "ve", "wa"; no repeated corner before a, d, g, q | 1 day | Low | One line of "oe be ve wa on ra", old against new, blind |
| 2 | **PenGPT paths, made offline**, with our timing, force and ink | Whole words with natural joins and a choice of hands | 1 day to try, about a week to ship | Medium: stroke order, coarse grid, data terms | Alex saves an SVG from [its demo](https://greydanus.github.io/pengpt/). Draw it and our page as plain lines, and compare blind |
| 3 | **Two or three skeletons for e, a, t, n, o, r, s**, never the same twice running, with shared drift | "letter" and "seen" stop looking stamped | 1–2 days | Low. Too much difference looks like two writers | "letter banana seen", blind pairs |
| 4 | **Some lifts inside words**, as a habit of each hand | Small gaps and fresh stroke starts | Half a day | Medium: random gaps look like faults | Lift by hand at three places in one line |
| 5 | **Median of three on live pen pressure** | Nothing on planned writing; fewer blobs with a stylus | An hour | Very low | Replay one stroke with a false spike |

## Gaps

- **Could not open:** the Reddit post (read the HandFonted repository instead) and the IAM-OnDB page (expired certificate).
- **Not run, by rule:** every model and the inkField demo. Speeds are the authors' own.
- **Not found:** a model with open weights that gives real timing and pressure with joined English writing.
- **Not measured:** how often real writers lift inside words. Effort figures are guesses.

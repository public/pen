# How to get past the plateau: Fable's review, 7 December 2026

Alex asked how to get out of the local optimum. This is the plan we agreed to follow. The answer is kept word for word; its crops were in a temporary folder.
Alex has no equipment for taking reference pictures, so move 1 uses the pictures we collected.

**State on 7 December:** move 1 is half done. Our blind tests compare our own versions, never a render with a real photo (`pen-30`). Move 2 is partly done:
room reflections, rounded film edges, new flow and softer drying are in `main`. Move 3 has not started (`pen-9`). Its one-day test will not work as written:
the brightness of one raking-light photo shows mostly slope, not height. See [paper-microstructure.md](paper-microstructure.md).

**Parameters or simulation (Alex, 7 December).** We aim to support several inks and pigments: fountain pen, gel, ballpoint and more. So ink and paper stay
parametric, and improvements come in two kinds: closer parameters for a reference picture, and a better simulation. For each difference from a photo, fit the existing
parameters first. Only what no setting can match is a simulation gap. Don't hard-code a fix for one ink or paper.

---

**Position:** this is neither a local optimum nor a pile of small gaps. The loop has no anchor, so it wanders under a structural ceiling, and it measures at a scale the simulation cannot resolve while never measuring the scale or mode the product needs.

## 1. Diagnosis

Checked:
- **Judge drift exceeds every round's movement.** The r0 set averaged 3.75 in round 0 and 5.00 in the blind test (shot 8: 2.5 then 5). The blind pairs are byte-identical, full-size copies of `rounds/r0` and `rounds/r4`; I could not confirm the first judge saw the same files. Rounds moved the average by +0.56 and −0.31.
- **6 of 8 is weak alone.** It has about a 14% chance under a coin flip, and three of the six were low or low-medium confidence.
- **The r4 loss has a concrete cause in code.** r4's `fineFibres` adds a rotation warp, triples the bend (6.0 against about 2.1) and drops the isotropic term. The paper grain is self-warped with two more octaves, and the edge cut gains two noise terms.
- **Sub-cell code is off at the default view.** At zoom 1 a pixel is about 59 µm (132 mm sheet, 2224 px), where `detail` is 0 and `closeUp` about 0.1.
- **No shot covers the hard requirement.** None of the 15 is over a web page (shot 9 is on paper) and none is at reading scale. In web mode the bare page is forced to white.
- **Shots sit below the grid.** Shot 5 measures about 15 µm per pixel from its 1.1 mm laid lines; I estimate 4–10 for shots 1, 2, 4, 7 and 8. A cell is 64 µm, so it covers 4–16 pixels.
- **Real fibres would be visible at that scale.** Pulp fibres are roughly 18–39 µm wide and 0.5–4 mm long ([Britannica](https://www.britannica.com/topic/softwood-fiber), [fibre width table](https://biotechnologyforbiofuels.biomedcentral.com/articles/10.1186/s13068-017-0980-0/tables/1)), so 2–10 pixels wide here.

Judgement (I am the same model family as the judges and had no reference photo either):
- r4's paper and ink interiors read as marbling or brushed oil paint, with furry edges on rough paper. r0 shows diagonal hatching; the r2 set looks like scratched plaster. So the swirl arrived between r2 and r4.
- Wet ink is a glossy tube in r0 and matte clay in r4; neither looks like a liquid film.
- No render shows a single discrete fibre. Everything a judge sees in shots 1–8 is shader noise, so the rounds tuned a noise function with nothing to compare against.
- Why nothing passes 5 is my inference; why r4 lost is the code diff.

What would prove me wrong:
- Reverting only the three noise edits and r4 still losing to r0.
- Five fresh judges agreeing within half a point on identical images.
- A render at one cell per pixel being mistaken for a photo at the same scale; then resolution is the only limit.

Crops:
- `/private/tmp/claude-501/s/219832886269/scratchpad/crops-strategy/1-r0.jpg`
- `/private/tmp/claude-501/s/219832886269/scratchpad/crops-strategy/1-r4.jpg`
- `/private/tmp/claude-501/s/219832886269/scratchpad/crops-strategy/8-r0.jpg`
- `/private/tmp/claude-501/s/219832886269/scratchpad/crops-strategy/8-r4.jpg`
- `/private/tmp/claude-501/s/219832886269/scratchpad/crops-strategy/11-r4.jpg`
- `/private/tmp/claude-501/s/219832886269/scratchpad/crops-strategy/5-r4-scale.jpg`

## 2. Structural or incremental

Structural:
- **The evaluation.** No reference, one judge, no web or reading-scale shots.
- **The wet film.** Its reflection slope is the gradient of film amount times a fixed 0.04 mm, capped at 22°, in a room that is a gradient plus one light. Tuning only trades tube for clay.
- **Detail below a cell.** The ink edge is a threshold on a blurred field plus noise, so it cannot follow fibres.
- **Dry media later.** Pencil and crayon deposit on the paper's high points, which needs real height data finer than a cell.

Incremental, but only once a reference exists: sheen, backlit balance, coffee-ring strength, pooling at stroke ends, width variation, highlighter.

## 3. Moves, in order

**Move 1: rebuild the measuring instrument.**
- Build: photograph 15–20 real samples from above with a millimetre scale (own pen and paper, wet and dry, three light angles) at about 60, 15 and 5 µm per pixel. Add reading-scale and web-mode shots matched to them.
- Why: today nobody knows which direction is better.
- Effort and risk: one to two days. The risk is over-fitting to one paper and ink.
- Run-time cost: none.
- One-day test: give judges one real crop beside r0 and r4 at the same scale, ask which is the photograph and what gave the others away. The tells, ranked by frequency, become the backlog.
- Other media: each new medium starts with its own reference set.

**Move 2: replace the wet-film hack.**
- Build: a film height bounded by a small contact angle, a rectangular window to reflect, and fibres breaking through the film as it sinks (film depth against micro height).
- Why: this is the judge's top complaint, and it shows at reading scale and in web mode through the light layer.
- Effort and risk: two to three days. The risk is that it looks right only at one light angle.
- Run-time cost: a few arithmetic operations and two or three reads; under 0.2 ms per draw, so under 0.4 ms in web mode against 6.5 ms today (my estimate).
- One-day test: hard-code the window shape in `roomLight`, cut `FILM_RELIEF_MM` about fivefold, and run the "which is the photograph" test on shots 2 and 8.
- Other media: gel and watercolour reuse it directly.

**Move 3: one shared paper microstructure map.**
- Build: a tileable texture of height and fibre direction at about 8 µm per texel, from raking-light photos of real paper or an offline fibre deposit. The scene shader reads it in place of `fineFibres`, the ink edge is pushed along fibre direction, and its downsampled copy feeds the simulation's permeability. Histogram-preserving blending hides the tiling in three fetches per pixel (Heitz and Neyret 2018; I read a search summary, not the paper).
- Why: it is the only route to fibre-following edges, and it is the prerequisite for pencil, crayon and watercolour granulation.
- Why third: it changes nothing at the default view.
- Effort and risk: four to six days. Risks are visible tiling and a generated map being procedural again.
- Run-time cost: it replaces about 27 noise evaluations per pixel with 3–6 fetches, so neutral or faster, in both draws. About 22 MB of texture.
- One-day test: use the brightness of one raking-light macro photo as the height tile, swap it in, and test against a real photo at 5 µm per pixel.

A learned image filter is not on this list: there is no paired data, and it would have to run twice per frame.

## 4. Evaluation loop

- Use forced choice against real photos at matched scale and crop, not absolute scores.
- Use five judgings per pair, with sides randomised.
- Keep r0 as a permanent anchor and include identical pairs to measure noise every round.
- Make three scales and web mode compulsory. Reading scale and web mode gate a release; macro is a stretch.
- Change one thing per round. Accept it only if it wins at least 4 of 5 on its target shots and loses none elsewhere.
- Judges list tells only. Values come from running variants, not from a judge that never runs the code.

## 5. Keep, revert, stop

Keep:
- The two-layer web output.
- Compressible paper and dents (shot 11 is the most convincing image).
- The fluorescent highlighter.
- Half the light returning without spreading.
- The r4 backlit fibre treatment (shot 5 is better by the judge and by my read).

Revert to r0:
- The `fineFibres` warp.
- The grain self-warp and two extra octaves.
- The added edge noise terms.
- The drying front and "relief under thin ink" tweaks, until they can be tested alone.

Stop:
- Single-judge absolute scores.
- Applying a judge's suggested values unrun.
- Further sheen and backlit tuning without a photo.
- New features until the instrument exists.
- Treating 4–15 µm per pixel as the only target.

## Not verified

- The text of the earlier reviews; I saw only the write-up's summary.
- The frame timings, which are from the write-up.
- The cost estimates for the moves; I ran nothing.
- Whether openly licensed micro-scale paper data exists; I did not search for it.

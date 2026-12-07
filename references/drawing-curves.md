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

## inkField's recordings

Missed in the first reading. [Its gallery](https://github.com/ileivoivm/inkField/tree/main/gallery/recordings) has 77 paintings stored as strokes: time, x and y, and sometimes pressure [R].

- 11 checked: a sample about every 17 ms in most, whole-pixel positions. 4 of the 11 have pressure [R].
- 68 of the 77 are credited to one artist, "aluan", and at least one is tagged "ai" [R].
- **Good for** natural speed, pressure and pauses in free strokes. **No good for** how far a hand strays, because nobody knows what curve was intended [I].
- Copyright stays with each painter [R]. Measure only; do not copy into the project.
- **Look:** four of its pictures show broad, broken brush and blotted ink. Striking, but not fountain pen [I]. The live demo would not open in the built-in browser, so it has not been seen moving.

## Still missing

- **How far people stray from a circle, ring or box with a pen on paper.** One search found none for how circles close. Collecting our own is ruled out, so look for existing stylus recordings (`pen-54`).
- **Not read:** "Gestures à Go Go" (2015) and "The Kinematic Theory Produces Human-Like Stroke Gestures" (2017), by Leiva, Martín-Albo and Plamondon. They compare generated gestures with people's [S], so may give the amounts. Their library pages came back empty.

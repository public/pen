# Building with ma

ma is a design system for Lit. This file is where to start when you build a screen on it: in ma's
repository, or in an app that installed it (`node_modules/ma/AGENTS.md`; every file linked here is
in the package too). You should not need to read ma's source to use it.

## What a screen must do for the person using it

Design for these first. A screen that follows every rule below but misses one of these is not done.

- **They know where they are, and how to get back.** Each view is a distinct place. Going into
  something goes deeper; coming back comes back; what they chose carries through.
- **They can glance in, act and leave.** A view they pass through stays part of what is around it;
  one they really enter takes over and the rest recedes. Never half and half.
- **Their attention lands on the one thing that matters, first.** What leads to it is quiet and it
  gets the room. Decide what that one thing is before anything else.
- **Space is part of the message.** Gaps and pauses are deliberate; movement ends in stillness.
- **They see what the machine actually says.** Exact values, ids and requests, in the machine's
  voice, not paraphrased.
- **It feels made by people, but only just.** One hand-made touch, at the thing that matters most,
  in an otherwise exact screen.
- **It feels part of something larger.** Edges that cut things off; a view into a running system.
- **Nothing is there for its own sake.** Every mark leads attention or tells them something.

## Building a screen, in order

1. **Say what the screen is for** in one line, and name the one thing that matters on it: the
   decision, the problem, the value to check.
2. **Choose its place.** A screen is a room (`data-ma-depth`, [move between pages](docs/how-to/move-between-pages.md)):
   is it a level deeper than where they came from, or beside it?
3. **Lay it on ma's grid, not your own.** `.ma-grid` for the page, `.ma-sub` for anything that lines
   up with it. Two left edges only: the section edge and the reading edge. Every height and gap a
   whole number of `--ma-h`. [Lay out a page](docs/how-to/lay-out-a-page.md) shows how.
4. **Use ma's parts before making any.** Rows for lists of things that happen (`<ma-row>`), the
   form layout (`.ma-form`), facts, filters, callouts, the rail, the headline: the
   [component reference](docs/reference/components.md) and the [CSS reference](docs/reference/css.md)
   say what each is for. An app-specific part is built from ma's tokens and parts, in the app.
5. **Give text its voice.** What a person or an agent wrote: the authored serif. The interface:
   the sans. What the machine reports (ids, hashes, timings, counts, requests): the mono.
6. **Colour by role, with a word and a shape.** Colour A: needs you, or a problem. Colour B:
   information, settled. Live: running. Never colour alone, never a whole sentence coloured.
7. **Put the one hand-made touch on the one thing that matters**, if anywhere: one per page at
   rest, plus the event happening now (an approval drawn as it happens, plain afterwards). A list
   never fills with hand-drawn marks.
8. **Move only when something happens**, by the motion tokens. Nothing on load or on a timer
   unless something is really happening; frequent actions barely move; keyboard actions never.
9. **Check it** in a browser at a phone width and a wide one (below), then review it against
   [review a screen](docs/how-to/review-a-screen.md).

## What Alex, who owns ma, wants and doesn't

- **Remove before adding.** Answer a problem by deleting something or changing a value before
  inventing a mechanism. Every round that added mechanisms was rejected.
- **Every shape, size, position and gap carries meaning.** Geometry that means nothing goes.
- **No islands.** Content sits on the page in ruled sections, not floating rounded boxes with
  shadows; only a panel inside a section, or something over the page, gets a surface.
- **No decoration, no metaphors.** Don't dress the screen as paper, print, film or optics, and
  don't explain it that way. No bevels, gloss, drop shadows, glows or gradients across objects.
- **Hard structure, rare organic moments.** A strict grid and baseline, so a deliberate break
  shows. Patterns stop at a deliberate edge (an infinite pattern has no scale).
- **The action sits where the thing is,** not in a toolbar elsewhere.
- **Dim, don't darken,** what recedes. Motion follows real events and dwell, never scroll alone.
- **Real values over abstraction.** Show the actual id, count or name.
- **Every flourish has a motive:** it says a state changed or leads to the action that matters.
  If it is there because it looks finished, delete it.
- **Labels in the interface's voice.** Mono is for the machine's own values (ids, hashes, timings,
  counts, requests), not for labels above headings.
- **Tint only what isn't the default.** A settled or passed state is its word and shape; a tint,
  badge or animation is for a problem, something running, or something that needs someone.
- **Copy about the person's task,** literally: not how the page is built, not hype.

## Failures seen so far

- **Repaint, not rebuild:** an app's own classes given ma's colours, keeping its own grid, cards,
  spacing and buttons. The fix is ma's grid and parts in the templates, and the old CSS deleted.
- **Values beside the tokens:** px radii, sizes and gaps; a quarter-step margin that pushes every
  line off the baseline. Every value comes from a token ([tokens](docs/reference/tokens.md)).
- **A third left edge**, or something placed past the section edge and clipped at the window.
- **Colour on paragraphs, small text stacked, stretched tiles, mixed control styles, pills and
  count badges, effects on small text, decoration added as flair.**
- **Type that breaks at one size:** check every screen at a phone width, not only wide.

## Checking a page

`ma/core/checks.js` measures a page as it renders: text contrast against what is behind it, ma's
components and parts on whole half-baselines, and nothing running off the window sideways.

```js
import { checkPage } from 'ma/core/checks.js';
const findings = checkPage();          // [] when the page passes
```

Run it in a browser test at 390 px and at a wide width, or paste
`(await import('/node_modules/ma/dist/core/checks.js')).checkPage()` into a page's console. A
deliberate break (a mark hung in the gutter) is marked `data-ma-bleed`; a part an app lets size
freely, `data-ma-free`. `onRhythm(el)` and `contrast(a, b)` are there for your own tests.

## Where everything is

- [docs/reference/tokens.md](docs/reference/tokens.md): every token, phone and wide defaults.
- [docs/reference/css.md](docs/reference/css.md): the stylesheet's classes and parts.
- [docs/reference/components.md](docs/reference/components.md): each component's attributes,
  slots, parts, events, tokens and an example.
- [docs/reference/core.md](docs/reference/core.md): rooms and page transitions, controllers, the
  ink renderer hook, the checks; [ink-lite.md](docs/reference/ink-lite.md) for light ink.
- [docs/how-to/](docs/how-to/): lay out a page, configure tokens, move between pages, extend a
  component, serve under a strict CSP, review a screen.
- [docs/explanation/](docs/explanation/): why ma works the way it does (outcomes, foundation,
  voices and colour, motion, what belongs in ma).
- [docs/tutorials/first-screen.md](docs/tutorials/first-screen.md): a first screen, start to end.

## Changing ma itself

Once per clone of ma's repository (a new worktree shares its clone's), and safe to run again:

```sh
mf setup            # credentials, Beads, the hooks that run mf prime, the microforge skill
fp install-hooks    # fp's advice when a branch for an issue starts, and before each commit
```

Before changing files, `fp plan FILE...` says *consider refactoring first* or *fine to change*,
which files usually change with them, and where to test; before a commit, the pre-commit hook
prints `fp review`'s advice. Both are advice, not rules: act on them within your task, or say why
not in the issue.

[docs/how-to/develop-ma.md](docs/how-to/develop-ma.md) has the build, the tests and every check CI
runs. A new attribute, slot, part or token on a component goes into the components reference in the
same change, and into its JSDoc (what it is for, what it is not for); `npm run check:reference`
fails otherwise.

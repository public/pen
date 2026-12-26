/* Checks an app can run on its own pages, the same ones ma's tests use: whole half-baselines,
   text contrast, and nothing running off the page sideways. Run them in a browser test, or paste
   `(await import('/node_modules/ma/dist/core/checks.js')).checkPage()` into the console of a page.
   They measure what the page renders, so they catch what reading the code misses (a part clipped at
   the window's edge, text below its contrast floor on one tint). */
/** the half-baseline (--ma-h) in px, as the page resolves it */
export function halfBaselinePx(el = document.documentElement) {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:var(--ma-h)';
    (el.shadowRoot ?? document.body).append(probe);
    const h = probe.getBoundingClientRect().height;
    probe.remove();
    return h;
}
/** whether an element's height is a whole number of half-baselines */
export function onRhythm(el) {
    const h = halfBaselinePx();
    const height = el.getBoundingClientRect().height;
    const units = height / h;
    /* layout rounds each line, and the measured --ma-h, to 1/64 px: allow half a pixel, and 1/64 px
       more for each half-baseline, so a tall heading isn't failed by rounding alone */
    const n = Math.round(units);
    return { height, h, units, ok: Math.abs(height - n * h) < 0.5 + n / 64 && n > 0 };
}
/** a CSS colour in any space the browser reads (oklab(), lch(), color(display-p3 …), a name) as sRGB
    [r, g, b, alpha], 0 to 255 and 0 to 1; one outside sRGB is clipped to it, as an sRGB screen shows it.
    Throws on what is no colour: an unread colour must not pass a check. */
export function rgb(c) {
    /* the browser converts, by relative colour syntax: the computed value is color(srgb …), unrounded.
       A value that only turns out invalid once computed (var(--nope)) inherits the wrapper's black,
       which isn't color(srgb …), so it can't pass for a colour that was read */
    const wrap = document.createElement('div'), probe = document.createElement('div');
    wrap.style.color = '#000';
    probe.style.color = `color(from ${c} srgb r g b / alpha)`;
    wrap.append(probe);
    document.body.append(wrap);
    const v = probe.style.color && getComputedStyle(probe).color;
    wrap.remove();
    if (!v.startsWith('color(srgb '))
        throw new Error(`ma: can't read the colour "${c}"`);
    /* `none` reads as 0 */
    const [r, g, b, a = 1] = v.slice('color(srgb '.length, -1).split(/[\s/]+/).map(n => Math.min(1, Math.max(0, Number(n) || 0)));
    const byte = (x) => Math.round(x * 255000) / 1000;
    return [byte(r), byte(g), byte(b), a];
}
/** a colour with alpha laid over an opaque one */
export function over(top, under) {
    const [r, g, b, a] = rgb(top), [R, G, B] = rgb(under);
    return `rgb(${r * a + R * (1 - a)}, ${g * a + G * (1 - a)}, ${b * a + B * (1 - a)})`;
}
const lin = (v) => (v /= 255, v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
export const luminance = (c) => { const [r, g, b] = rgb(c); return .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b); };
/** WCAG contrast of a colour (text, an edge) on a background; alpha counts: the background is laid over
    white and the colour over that */
export function contrast(a, b) {
    const under = over(b, '#fff');
    const [x, y] = [luminance(over(a, under)), luminance(under)].sort((p, q) => q - p);
    return (x + .05) / (y + .05);
}
/** the colour a custom property resolves to on an element */
export function token(el, name) {
    const probe = document.createElement('div');
    probe.style.color = `var(${name})`;
    (el.shadowRoot ?? el).append(probe);
    const v = getComputedStyle(probe).color;
    probe.remove();
    return v;
}
/** the colour behind an element: its own and its ancestors' backgrounds laid over each other */
export function backdrop(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement ?? (e.getRootNode().host ?? null)) {
        const bg = getComputedStyle(e).backgroundColor;
        if (rgb(bg)[3] > 0) {
            layers.push(bg);
            if (rgb(bg)[3] >= 1)
                break;
        }
    }
    let colour = 'rgb(255, 255, 255)';
    for (const c of layers.reverse())
        colour = rgb(c)[3] >= 1 ? c : over(c, colour);
    return colour;
}
/* ends each finding's detail: where to read on, as paths in ma's folder, wherever an app has it */
const READ_ON = " (ma's docs/how-to/build-a-screen.md; skill ma-design-review)";
/* every element under root, shadow roots included */
function* walk(root) {
    for (const el of Array.from(root.children)) {
        yield el;
        if (el.shadowRoot)
            yield* walk(el.shadowRoot);
        yield* walk(el);
    }
}
/* inside a box that scrolls or clips sideways (a code block, a corridor that scrolls): reaching past the window there is by design */
function inScroller(el) {
    for (let e = el.parentElement ?? (el.getRootNode().host ?? null); e && e !== document.documentElement; e = e.parentElement ?? (e.getRootNode().host ?? null)) {
        if (/auto|scroll|hidden|clip/.test(getComputedStyle(e).overflowX))
            return true;
    }
    return false;
}
const label = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '');
/* the colour the eye reads text in: its own, unless it is printed in a layer that multiplies (ma-mix's
   two colours). Then it darkens what is under it (on a dark ground it all but vanishes), and where a
   copy of the words lies over it, that copy's colour darkens it too */
function inkOf(el, under) {
    const own = getComputedStyle(el), path = [];
    let layer = el;
    for (; layer && getComputedStyle(layer).mixBlendMode !== 'multiply'; layer = layer.parentElement) {
        path.unshift(Array.prototype.indexOf.call(layer.parentNode?.children ?? [], layer));
    }
    if (!layer?.parentNode)
        return own.color;
    /* a background inside the layer (a highlighter, a chip) is multiplied into the ground along with the
       ink, so it can't be what the ink is multiplied into: such text is measured by its own colours */
    for (let e = el; e && e !== layer.parentElement; e = e.parentElement) {
        if (rgb(getComputedStyle(e).backgroundColor)[3] > 0)
            return own.color;
    }
    /* a copy set within a quarter of the type's size is taken to lie over the words, as ma-mix's do,
       settled or not: an estimate, not a test of the strokes */
    const at = layer.getBoundingClientRect(), near = parseFloat(own.fontSize) / 4;
    const inks = [own.color];
    for (const twin of Array.from(layer.parentNode.children)) {
        if (twin === layer || twin.textContent !== layer.textContent || getComputedStyle(twin).mixBlendMode !== 'multiply')
            continue;
        const box = twin.getBoundingClientRect();
        const covers = Math.abs(box.x - at.x) <= near && Math.abs(box.y - at.y) <= near && Math.abs(box.width - at.width) <= 1 && Math.abs(box.height - at.height) <= 1;
        const same = path.reduce((e, i) => e?.children[i], twin);
        if (covers && same?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
            inks.push(getComputedStyle(same).color);
    }
    /* multiply: each channel darkens what is under by its own share, as far as the ink is opaque */
    const seen = inks.reduce((c, ink) => {
        const [r, g, b, a] = rgb(ink);
        return [c[0] * (1 - a + a * r / 255), c[1] * (1 - a + a * g / 255), c[2] * (1 - a + a * b / 255)];
    }, rgb(under).slice(0, 3));
    return `rgb(${seen.join(' ')})`;
}
/**
 * Checks a page as rendered and returns what fails, empty when it passes:
 * - contrast: every element with its own visible text against its backdrop, under `floor` (4.5),
 *   aria-hidden or not; wholly transparent text, its own or an ancestor's, isn't measured;
 * - rhythm: every block-level ma component (ma-*) and ma part (class .ma-*) whose height isn't a
 *   whole number of half-baselines (a part an app marks data-ma-free is exempt);
 * - overflow: the page scrolls sideways, or an element reaches past the window's edge (not inside a
 *   box that scrolls sideways itself, not one marked data-ma-bleed, and not aria-hidden decoration,
 *   which hangs past the edge by design; if it makes the page scroll, that is still found).
 */
export function checkPage(root = document.body, { floor = 4.5 } = {}) {
    const found = [];
    const width = document.documentElement.clientWidth;
    const fail = (check, element, detail) => found.push({ check, element, detail: detail + READ_ON });
    if (document.documentElement.scrollWidth > width + 1)
        fail('overflow', null, `the page scrolls sideways: ${document.documentElement.scrollWidth}px wide in a ${width}px window`);
    for (const el of walk(root)) {
        const cs = getComputedStyle(el);
        /* aria-hidden hides from a screen reader, not from the eye: it is measured like the rest */
        if (cs.display === 'none' || cs.visibility === 'hidden')
            continue;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height)
            continue;
        const text = Array.from(el.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
        /* wholly transparent text shows nothing itself: something else draws the words (ma-mix's colour layers) */
        if (text && el.checkVisibility({ checkOpacity: true }) && rgb(cs.color)[3] > 0) {
            const under = backdrop(el), ratio = contrast(inkOf(el, under), under);
            if (ratio < floor)
                fail('contrast', el, `${label(el)}: text ${ratio.toFixed(2)}:1, under ${floor}:1`);
        }
        const ours = el.tagName.startsWith('MA-') || [...el.classList].some(c => c.startsWith('ma-') && c !== 'ma-grid' && c !== 'ma-sub' && c !== 'ma-light' && c !== 'ma-dark');
        /* block-level boxes only: a glyph or chip set in a line of text (inline, inline-block…) sits on the line's rhythm */
        /* block-level boxes a line or more tall: a glyph shorter than a line (a status shape) sits on its line */
        if (ours && !el.hasAttribute('data-ma-free') && !cs.display.startsWith('inline') && cs.display !== 'contents' && box.height >= 2 * halfBaselinePx() - .5) {
            const r = onRhythm(el);
            if (!r.ok)
                fail('rhythm', el, `${label(el)}: ${r.height.toFixed(1)}px is ${r.units.toFixed(2)} half-baselines`);
        }
        if ((box.left < -1 || box.right > width + 1) && !el.closest('[aria-hidden="true"]')) {
            const clipped = cs.position !== 'fixed' && !el.closest('[data-ma-bleed]') && !inScroller(el);
            if (clipped)
                fail('overflow', el, `${label(el)} reaches past the window: ${Math.round(box.left)}..${Math.round(box.right)}px of ${width}px`);
        }
    }
    return found;
}

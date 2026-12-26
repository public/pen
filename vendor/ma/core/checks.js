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
/** a computed colour as [r, g, b, alpha] */
export function rgb(c) {
    const probe = document.createElement('div');
    probe.style.color = c;
    document.body.append(probe);
    const v = getComputedStyle(probe).color;
    probe.remove();
    const m = v.match(/[\d.]+/g).map(Number);
    if (v.startsWith('color(srgb'))
        return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1];
    return [m[0], m[1], m[2], m[3] ?? 1];
}
/** a colour with alpha laid over an opaque one */
export function over(top, under) {
    const [r, g, b, a] = rgb(top), [R, G, B] = rgb(under);
    return `rgb(${r * a + R * (1 - a)}, ${g * a + G * (1 - a)}, ${b * a + B * (1 - a)})`;
}
const lin = (v) => (v /= 255, v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
export const luminance = (c) => { const [r, g, b] = rgb(c); return .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b); };
/** WCAG contrast between two colours */
export function contrast(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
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
/**
 * Checks a page as rendered and returns what fails, empty when it passes:
 * - contrast: every element with its own visible text against its backdrop, under `floor` (4.5);
 * - rhythm: every block-level ma component (ma-*) and ma part (class .ma-*) whose height isn't a
 *   whole number of half-baselines (a part an app marks data-ma-free is exempt);
 * - overflow: the page scrolls sideways, or an element reaches past the window's edge (not inside a
 *   box that scrolls sideways itself, and not one marked data-ma-bleed).
 */
export function checkPage(root = document.body, { floor = 4.5 } = {}) {
    const found = [];
    const width = document.documentElement.clientWidth;
    const fail = (check, element, detail) => found.push({ check, element, detail: detail + READ_ON });
    if (document.documentElement.scrollWidth > width + 1)
        fail('overflow', null, `the page scrolls sideways: ${document.documentElement.scrollWidth}px wide in a ${width}px window`);
    for (const el of walk(root)) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"]'))
            continue;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height)
            continue;
        const text = Array.from(el.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
        if (text && cs.opacity !== '0') {
            const ratio = contrast(cs.color, backdrop(el));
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
        if (box.left < -1 || box.right > width + 1) {
            const clipped = cs.position !== 'fixed' && !el.closest('[data-ma-bleed]') && !inScroller(el);
            if (clipped)
                fail('overflow', el, `${label(el)} reaches past the window: ${Math.round(box.left)}..${Math.round(box.right)}px of ${width}px`);
        }
    }
    return found;
}
